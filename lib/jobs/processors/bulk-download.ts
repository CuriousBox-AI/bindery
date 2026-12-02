import { GetObjectCommand } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { ItemType } from "@prisma/client";
import archiver from "archiver";
import { UnrecoverableError } from "bullmq";
import { PassThrough, Readable } from "stream";

import { buildBulkDownloadStructure } from "@/lib/dataroom/build-bulk-download-structure";
import { collectDescendantIds } from "@/lib/dataroom/build-folder-hierarchy";
import { sendDownloadReadyEmail } from "@/lib/emails/send-download-ready-email";
import { getS3Client } from "@/lib/files/aws-client";
import {
  type S3KeyInfo,
  generateFreshPresignedUrl,
} from "@/lib/files/bulk-download-presign";
import prisma from "@/lib/prisma";
import { downloadJobStore } from "@/lib/redis-download-job-store";
import { getStorageConfig } from "@/lib/storage/config";
import {
  type WatermarkConfig,
  buildWatermarkedPdf,
} from "@/lib/utils/watermark-pdf";

import type { JobContext } from "./context";

// Maximum files per ZIP part
const MAX_FILES_PER_BATCH = 500;
// Maximum (estimated) size of a single ZIP part
const MAX_ZIP_SIZE_BYTES = 500 * 1024 * 1024;
// Estimated size for files where size info is missing
const UNKNOWN_FILE_SIZE_ESTIMATE = 10 * 1024 * 1024;
// Threshold above which we don't store the per-document list in downloadMetadata
const DOCUMENT_LIST_METADATA_THRESHOLD = 100;

/** Storage prefix for generated ZIPs (cleaned up by the maintenance job). */
export const BULK_DOWNLOAD_PREFIX = "downloads";
/** ZIPs and their job records expire after three days. */
export const DOWNLOAD_RETENTION_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Generate a UTC timestamp in the format: "20260202T131428Z"
 * @returns Formatted UTC timestamp
 */
function generateTimestamp(): string {
  return new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/**
 * Generate a zip filename.
 * Full dataroom: "Dataroom Name-20260202T131428Z[-001]"
 * Folder download: "Dataroom Name-FolderName-20260202T131428Z[-001]"
 */
function generateZipFileName(
  dataroomName: string,
  timestamp: string,
  partNumber?: number,
  folderName?: string,
): string {
  const paddedPart = partNumber?.toString().padStart(3, "0") ?? "";
  const base = folderName
    ? `${dataroomName}-${folderName}-${timestamp}`
    : `${dataroomName}-${timestamp}`;

  return `${base}${paddedPart ? `-${paddedPart}` : ""}`;
}

export type BulkDownloadFolderStructure = {
  [key: string]: {
    name: string;
    path: string;
    files: {
      name: string;
      key: string;
      type?: string;
      numPages?: number;
      needsWatermark?: boolean;
      size?: number; // File size in bytes
    }[];
  };
};

/**
 * When `sourceContext` is provided the task fetches dataroom folders,
 * documents and permissions itself, builds the folder structure, persists
 * download views. This is the path used by
 * the viewer-facing folder/bulk download endpoints so the API can return a
 * jobId immediately without doing heavy DB work under the request timeout.
 *
 * When `folderStructure` + `fileKeys` are provided directly (legacy path
 * used by the team admin endpoint) the task skips that work and runs the
 * zip pipeline against the supplied structure.
 */
export type BulkDownloadPayload = {
  jobId: string;
  dataroomId: string;
  dataroomName: string;
  teamId: string;
  /** Ignored: all files live in the configured bucket. */
  sourceBucket?: string;
  // Optional pre-built folder structure (admin path)
  folderStructure?: BulkDownloadFolderStructure;
  fileKeys?: string[];
  // Optional context that lets the task build the folder structure itself
  sourceContext?: {
    type: "bulk" | "folder";
    folderId?: string;
    linkId: string;
    viewId: string;
    viewerId?: string;
    viewerEmail?: string;
    groupId?: string;
    permissionGroupId?: string;
    verified: boolean;
    enableWatermark: boolean;
    /** Ignored; kept so older queued payloads stay valid. */
    notifySlack?: boolean;
  };
  watermarkConfig?: {
    enabled: boolean;
    config?: any;
    viewerData?: {
      email?: string | null;
      date?: string;
      time?: string;
      link?: string | null;
      ipAddress?: string;
    };
  };
  viewId?: string;
  viewerId?: string;
  viewerEmail?: string;
  linkId?: string;
  userId?: string;
  emailNotification?: boolean;
  emailAddress?: string;
  folderName?: string;
};

/**
 * Build one or more ZIP archives of a dataroom (or folder) in storage and
 * record presigned download links on the download job.
 */
export async function bulkDownload(
  payload: BulkDownloadPayload,
  ctx: JobContext,
) {
  const {
    jobId,
    dataroomId,
    dataroomName,
    teamId,
    watermarkConfig,
    emailNotification,
    emailAddress,
    sourceContext,
  } = payload;

  let folderStructure = payload.folderStructure;
  let fileKeys = payload.fileKeys;
  let folderName = payload.folderName;

  const downloadTimestamp = generateTimestamp();

  try {
    if (sourceContext) {
      const built = await buildDownloadContext(
        { jobId, dataroomId, dataroomName, teamId, sourceContext },
        ctx,
      );
      folderStructure = built.folderStructure;
      fileKeys = built.fileKeys;
      if (sourceContext.type === "folder" && built.folderName) {
        folderName = built.folderName;
      }
    }

    if (!folderStructure || !fileKeys) {
      throw new Error("Missing folderStructure/fileKeys for bulk download");
    }

    if (fileKeys.length === 0) {
      await downloadJobStore.updateJob(jobId, {
        status: "FAILED",
        error: "No files available to download",
      });
      return { success: false, jobId, downloadUrls: [] };
    }

    await downloadJobStore.updateJob(jobId, {
      status: "PROCESSING",
      phase: "ZIPPING",
      processedFiles: 0,
      progress: 0,
      totalFiles: fileKeys.length,
    });

    const batches = splitFilesIntoBatches(folderStructure, fileKeys);
    const totalBatches = batches.length;
    const totalFiles = fileKeys.length;
    let processedFiles = 0;

    const downloadUrls: string[] = [];
    const downloadS3Keys: S3KeyInfo[] = [];

    for (let i = 0; i < batches.length; i++) {
      const batchNumber = i + 1;
      const zipFileName = generateZipFileName(
        dataroomName,
        downloadTimestamp,
        totalBatches > 1 ? batchNumber : undefined,
        folderName,
      );

      const s3Key = await zipBatch({
        key: `${BULK_DOWNLOAD_PREFIX}/${teamId}/${jobId}/${zipFileName}.zip`,
        folderStructure: batches[i].folderStructure,
        watermarkConfig,
        onFileAdded: async () => {
          processedFiles++;
          if (processedFiles % 10 === 0 || processedFiles === totalFiles) {
            const progress = Math.min(
              99,
              Math.round((processedFiles / totalFiles) * 100),
            );
            await downloadJobStore.updateJob(jobId, {
              processedFiles,
              progress,
            });
            await ctx.setProgress(progress, `${processedFiles} / ${totalFiles} files`);
          }
        },
      });

      downloadS3Keys.push(s3Key);
      downloadUrls.push(await generateFreshPresignedUrl(teamId, s3Key));
      ctx.log(`ZIP part ${batchNumber}/${totalBatches} ready`, {
        key: s3Key.key,
      });
    }

    const completedJob = await downloadJobStore.updateJob(jobId, {
      status: "COMPLETED",
      processedFiles: totalFiles,
      progress: 100,
      downloadUrls,
      downloadS3Keys,
      completedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + DOWNLOAD_RETENTION_MS).toISOString(),
    });

    if (emailNotification && emailAddress && completedJob) {
      await sendEmailNotification({
        emailAddress,
        dataroomName,
        jobId,
        teamId,
        dataroomId,
        expiresAt: completedJob.expiresAt,
        linkId: payload.linkId,
      });
    }

    return { success: true, jobId, downloadUrls };
  } catch (error) {
    const isPermissionFailure = error instanceof DownloadNotPermittedError;
    const userMessage = isPermissionFailure
      ? error.userMessage
      : error instanceof Error
        ? error.message
        : String(error);

    await downloadJobStore.updateJob(jobId, {
      status: "FAILED",
      error: userMessage,
    });

    // Permission failures aren't transient: don't retry them.
    if (isPermissionFailure) {
      throw new UnrecoverableError(userMessage);
    }
    throw error;
  }
}

/** Read an object from the bucket as a stream. */
async function getObjectStream(key: string): Promise<Readable> {
  const response = await getS3Client().send(
    new GetObjectCommand({ Bucket: getStorageConfig().bucket, Key: key }),
  );
  if (!response.Body) throw new Error(`Empty object body for ${key}`);
  return response.Body as Readable;
}

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

/**
 * Stream a ZIP of the given folder structure straight into storage.
 * Files flagged `needsWatermark` are watermarked (as PDFs) on the way in.
 */
async function zipBatch({
  key,
  folderStructure,
  watermarkConfig,
  onFileAdded,
}: {
  key: string;
  folderStructure: BulkDownloadFolderStructure;
  watermarkConfig?: BulkDownloadPayload["watermarkConfig"];
  onFileAdded: () => Promise<void>;
}): Promise<S3KeyInfo> {
  const { bucket, region } = getStorageConfig();
  const archive = archiver("zip", { zlib: { level: 6 } });
  const body = new PassThrough();
  archive.pipe(body);

  const upload = new Upload({
    client: getS3Client(),
    params: {
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: "application/zip",
    },
    queueSize: 4,
    partSize: 16 * 1024 * 1024,
  });
  const uploadDone = upload.done();

  const archiveError = new Promise<never>((_, reject) => {
    archive.on("error", reject);
    archive.on("warning", (err) => {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") reject(err);
    });
  });

  const usedNames = new Set<string>();
  const uniqueName = (name: string) => {
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
    const dot = name.lastIndexOf(".");
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    for (let n = 2; ; n++) {
      const candidate = `${base} (${n})${ext}`;
      if (!usedNames.has(candidate)) {
        usedNames.add(candidate);
        return candidate;
      }
    }
  };

  // Fetch the next object only once the previous entry has been written, so
  // we never hold more than one open download stream.
  const appendAndWait = async (source: Buffer | Readable, name: string) => {
    const written = new Promise<void>((resolve) =>
      archive.once("entry", () => resolve()),
    );
    archive.append(source, { name: uniqueName(name) });
    await written;
  };

  const watermarkEnabled =
    !!watermarkConfig?.enabled && !!watermarkConfig.config;

  const addFiles = async () => {
    const folders = Object.values(folderStructure).sort((a, b) =>
      a.path.localeCompare(b.path),
    );
    for (const folder of folders) {
      const dir = folder.path.replace(/^\/+/, "");
      for (const file of folder.files) {
        if (!file.key) continue;

        let name = file.name;
        if (file.needsWatermark && watermarkEnabled) {
          const bytes = await streamToBuffer(await getObjectStream(file.key));
          const watermarked = await buildWatermarkedPdf({
            fileBytes: new Uint8Array(bytes),
            fileType: file.type === "pdf" ? "pdf" : "image",
            watermarkConfig: watermarkConfig!.config as WatermarkConfig,
            viewerData: watermarkConfig!.viewerData ?? {},
            numPages: file.numPages ?? 1,
            flatten: true,
          });
          if (!name.toLowerCase().endsWith(".pdf")) name = `${name}.pdf`;
          await appendAndWait(
            Buffer.from(watermarked),
            dir ? `${dir}/${name}` : name,
          );
        } else {
          await appendAndWait(
            await getObjectStream(file.key),
            dir ? `${dir}/${name}` : name,
          );
        }
        await onFileAdded();
      }
    }
    await archive.finalize();
  };

  await Promise.race([
    Promise.all([addFiles(), uploadDone]),
    archiveError,
  ]);

  return { bucket, key, region };
}

interface FileBatch {
  folderStructure: BulkDownloadFolderStructure;
  fileKeys: string[];
  knownSizeBytes: number;
  estimatedSizeBytes: number;
  knownSizeFiles: number;
  unknownSizeFiles: number;
}

interface FileInfo {
  key: string;
  folderPath: string;
  size: number;
  file: BulkDownloadFolderStructure[string]["files"][number];
}

function splitFilesIntoBatches(
  folderStructure: BulkDownloadFolderStructure,
  fileKeys: string[],
): FileBatch[] {
  const batches: FileBatch[] = [];

  // Build a list of files with their info
  const filesWithInfo: FileInfo[] = [];
  const fileKeysSet = new Set(fileKeys);
  for (const [path, folder] of Object.entries(folderStructure)) {
    for (const file of folder.files) {
      if (file.key && fileKeysSet.has(file.key)) {
        filesWithInfo.push({
          key: file.key,
          folderPath: path,
          size: file.size || 0, // Default to 0 if size unknown
          file,
        });
      }
    }
  }

  // Check if we have size information for most files
  const filesWithSize = filesWithInfo.filter((f) => f.size > 0);
  const hasSizeInfo = filesWithSize.length > filesWithInfo.length * 0.5; // At least 50% have size

  if (hasSizeInfo) {
    // Size-based batching
    let currentBatch: FileInfo[] = [];
    let currentBatchSize = 0;

    for (const fileInfo of filesWithInfo) {
      const fileSize = fileInfo.size || UNKNOWN_FILE_SIZE_ESTIMATE; // Estimate for unknown sizes

      // If adding this file would exceed limit, start a new batch
      // Also cap the number of files per ZIP part
      if (
        currentBatch.length > 0 &&
        (currentBatchSize + fileSize > MAX_ZIP_SIZE_BYTES ||
          currentBatch.length >= MAX_FILES_PER_BATCH)
      ) {
        batches.push(buildBatchFromFiles(currentBatch, folderStructure));
        currentBatch = [];
        currentBatchSize = 0;
      }

      currentBatch.push(fileInfo);
      currentBatchSize += fileSize;
    }

    // Don't forget the last batch
    if (currentBatch.length > 0) {
      batches.push(buildBatchFromFiles(currentBatch, folderStructure));
    }
  } else {
    // Fallback to count-based batching if no size info
    for (let i = 0; i < filesWithInfo.length; i += MAX_FILES_PER_BATCH) {
      const batchFiles = filesWithInfo.slice(i, i + MAX_FILES_PER_BATCH);
      batches.push(buildBatchFromFiles(batchFiles, folderStructure));
    }
  }

  return batches;
}

function buildBatchFromFiles(
  files: FileInfo[],
  folderStructure: BulkDownloadFolderStructure,
): FileBatch {
  const batchFolderStructure: BulkDownloadFolderStructure = {};
  const batchFileKeys: string[] = [];
  let knownSizeBytes = 0;
  let estimatedSizeBytes = 0;
  let knownSizeFiles = 0;
  let unknownSizeFiles = 0;

  for (const fileInfo of files) {
    batchFileKeys.push(fileInfo.key);
    if (fileInfo.size > 0) {
      knownSizeBytes += fileInfo.size;
      estimatedSizeBytes += fileInfo.size;
      knownSizeFiles += 1;
    } else {
      estimatedSizeBytes += UNKNOWN_FILE_SIZE_ESTIMATE;
      unknownSizeFiles += 1;
    }

    // Initialize folder if not exists in batch
    if (!batchFolderStructure[fileInfo.folderPath]) {
      batchFolderStructure[fileInfo.folderPath] = {
        name: folderStructure[fileInfo.folderPath].name,
        path: folderStructure[fileInfo.folderPath].path,
        files: [],
      };
    }

    batchFolderStructure[fileInfo.folderPath].files.push(fileInfo.file);
  }

  // Ensure all parent folders are included
  for (const path of Object.keys(batchFolderStructure)) {
    const pathParts = path.split("/").filter(Boolean);
    let currentPath = "";

    for (const part of pathParts) {
      currentPath += "/" + part;
      if (!batchFolderStructure[currentPath] && folderStructure[currentPath]) {
        batchFolderStructure[currentPath] = {
          name: folderStructure[currentPath].name,
          path: folderStructure[currentPath].path,
          files: [], // Empty files array for intermediate folders
        };
      }
    }
  }

  return {
    folderStructure: batchFolderStructure,
    fileKeys: batchFileKeys,
    knownSizeBytes,
    estimatedSizeBytes,
    knownSizeFiles,
    unknownSizeFiles,
  };
}

interface BuildDownloadContextParams {
  jobId: string;
  dataroomId: string;
  dataroomName: string;
  teamId: string;
  sourceContext: NonNullable<BulkDownloadPayload["sourceContext"]>;
}

interface BuildDownloadContextResult {
  folderStructure: BulkDownloadFolderStructure;
  fileKeys: string[];
  folderName?: string;
}

/**
 * Sentinel error thrown by the validation step when the link is no longer
 * permitted to download. The task's catch block converts it into a clean
 * "FAILED" job status with a user-facing message instead of a noisy stack.
 */
class DownloadNotPermittedError extends Error {
  constructor(public readonly userMessage: string) {
    super(userMessage);
    this.name = "DownloadNotPermittedError";
  }
}

/**
 * Re-validate the link/dataroom against the live DB before doing any work.
 * Defends against the time-of-check / time-of-use gap between the request
 * handler returning `202` and the job actually running: a link
 * could have been archived, deleted, expired, or had download disabled
 * in that window.
 *
 * Returns the *live* values for fields the rest of the pipeline depends on
 * (`enableWatermark`, `permissionGroupId`) so we never trust the snapshot
 * the API put on the wire.
 */
async function revalidateDownloadContext(params: {
  jobId: string;
  dataroomId: string;
  teamId: string;
  type: "bulk" | "folder";
  linkId: string;
}): Promise<{
  enableWatermark: boolean;
  permissionGroupId: string | null;
}> {
  const { jobId, dataroomId, teamId, type, linkId } = params;

  await downloadJobStore.updateJob(jobId, { phase: "VALIDATING" });

  const link = await prisma.link.findUnique({
    where: { id: linkId },
    select: {
      id: true,
      teamId: true,
      allowDownload: true,
      isArchived: true,
      deletedAt: true,
      expiresAt: true,
      enableWatermark: true,
      permissionGroupId: true,
      dataroom: {
        select: { id: true, allowBulkDownload: true },
      },
    },
  });

  const NOT_PERMITTED = new DownloadNotPermittedError(
    "This download is no longer available. The link may have been archived, expired, or had its permissions changed.",
  );

  if (!link || !link.dataroom) throw NOT_PERMITTED;
  if (link.dataroom.id !== dataroomId) throw NOT_PERMITTED;
  if (link.teamId !== teamId) throw NOT_PERMITTED;
  if (!link.allowDownload) throw NOT_PERMITTED;
  if (link.isArchived) throw NOT_PERMITTED;
  if (link.deletedAt) throw NOT_PERMITTED;
  if (link.expiresAt && link.expiresAt < new Date()) throw NOT_PERMITTED;
  if (type === "bulk" && !link.dataroom.allowBulkDownload) throw NOT_PERMITTED;

  return {
    enableWatermark: !!link.enableWatermark,
    permissionGroupId: link.permissionGroupId ?? null,
  };
}

/**
 * Heavy work that used to live in the API handlers: re-validate the link,
 * load the relevant folders/documents/permissions, build the folder
 * structure and file list, persist `view.createMany` rows for analytics
 * Performed in the worker so the API can return a jobId immediately.
 */
async function buildDownloadContext(
  {
    jobId,
    dataroomId,
    dataroomName,
    teamId,
    sourceContext,
  }: BuildDownloadContextParams,
  ctx: JobContext,
): Promise<BuildDownloadContextResult> {
  const {
    type,
    folderId,
    linkId,
    viewId,
    viewerId,
    viewerEmail,
    groupId,
    verified,
  } = sourceContext;

  if (type === "folder" && !folderId) {
    throw new Error("folderId is required for folder downloads");
  }

  // 1. Re-validate the link/dataroom against the live DB. We use the live
  //    `enableWatermark` and `permissionGroupId` from here on, ignoring
  //    any snapshots in `sourceContext`.
  const { enableWatermark, permissionGroupId } = await revalidateDownloadContext(
    { jobId, dataroomId, teamId, type, linkId },
  );

  // 2. Heavy DB work + tree building.
  await downloadJobStore.updateJob(jobId, { phase: "BUILDING" });

  // Load all folders for this dataroom – needed for hierarchy traversal and
  // path computation.
  const allDataroomFolders = await prisma.dataroomFolder.findMany({
    where: { dataroomId },
    select: { id: true, name: true, path: true, parentId: true },
  });

  let rootFolder:
    | { id: string; name: string; path: string; parentId: string | null }
    | undefined;

  let foldersInScope = allDataroomFolders;
  if (type === "folder") {
    rootFolder = allDataroomFolders.find((f) => f.id === folderId);
    if (!rootFolder) {
      throw new Error(`Folder ${folderId} not found for dataroom ${dataroomId}`);
    }
    const descendantIds = collectDescendantIds(folderId!, allDataroomFolders);
    foldersInScope = allDataroomFolders.filter(
      (f) => f.id === folderId || descendantIds.has(f.id),
    );
  }

  // DB-level prune: documents whose primary version is in VERCEL_BLOB
  // can never be bulk-downloaded, so don't even pull them off the wire.
  // We still re-check `type === "notion"` in memory because `type` is
  // nullable and Prisma's `not` operator treats NULL as a non-match.
  const documentsInScope = await prisma.dataroomDocument.findMany({
    where: {
      dataroomId,
      ...(type === "folder"
        ? { folderId: { in: foldersInScope.map((f) => f.id) } }
        : {}),
      document: {
        versions: {
          some: {
            isPrimary: true,
            storageType: { not: "VERCEL_BLOB" },
          },
        },
      },
    },
    select: {
      id: true,
      folderId: true,
      document: {
        select: {
          id: true,
          name: true,
          versions: {
            where: { isPrimary: true },
            select: {
              type: true,
              file: true,
              storageType: true,
              originalFile: true,
              numPages: true,
              contentType: true,
              fileSize: true,
            },
            take: 1,
          },
        },
      },
    },
  });

  // Apply per-group permissions (canDownload). We use the live
  // `permissionGroupId` from the link, not the snapshot in `sourceContext`.
  let effectiveFolders = foldersInScope;
  let effectiveDocuments = documentsInScope;
  const effectiveGroupId = groupId || permissionGroupId;

  if (effectiveGroupId) {
    let groupPermissions: { itemType: ItemType; itemId: string }[] = [];

    if (groupId) {
      groupPermissions = await prisma.viewerGroupAccessControls.findMany({
        where: { groupId, canDownload: true },
        select: { itemType: true, itemId: true },
      });
    } else if (permissionGroupId) {
      groupPermissions = await prisma.permissionGroupAccessControls.findMany({
        where: { groupId: permissionGroupId, canDownload: true },
        select: { itemType: true, itemId: true },
      });
    }

    const permittedFolderIds = new Set<string>();
    const permittedDocumentIds = new Set<string>();
    for (const p of groupPermissions) {
      if (p.itemType === ItemType.DATAROOM_FOLDER) {
        permittedFolderIds.add(p.itemId);
      } else if (p.itemType === ItemType.DATAROOM_DOCUMENT) {
        permittedDocumentIds.add(p.itemId);
      }
    }

    effectiveFolders = effectiveFolders.filter((f) =>
      permittedFolderIds.has(f.id),
    );
    effectiveDocuments = effectiveDocuments.filter((d) =>
      permittedDocumentIds.has(d.id),
    );
  }

  const { folderStructure, fileKeys, downloadableDocuments } =
    buildBulkDownloadStructure({
      fullFolders: type === "folder" ? foldersInScope : allDataroomFolders,
      includedFolders: effectiveFolders,
      includedDocuments: effectiveDocuments,
      enableWatermark,
      rootFolder:
        type === "folder" && rootFolder
          ? { id: rootFolder.id, name: rootFolder.name }
          : undefined,
    });

  ctx.log("Built folder download context", {
    jobId,
    type,
    folderCount: effectiveFolders.length,
    documentCount: effectiveDocuments.length,
    downloadableDocuments: downloadableDocuments.length,
    fileKeys: fileKeys.length,
  });

  // Persist analytics rows.
  if (downloadableDocuments.length > 0) {
    const downloadType = type === "folder" ? "FOLDER" : "BULK";
    const includeDocumentsList =
      downloadableDocuments.length < DOCUMENT_LIST_METADATA_THRESHOLD;
    const summaryMetadata =
      type === "folder"
        ? {
            folderName: rootFolder!.name,
            folderPath: rootFolder!.path,
            documentCount: downloadableDocuments.length,
          }
        : {
            dataroomName,
            documentCount: downloadableDocuments.length,
          };
    const downloadMetadata = includeDocumentsList
      ? {
          ...summaryMetadata,
          documents: downloadableDocuments.map((doc) => ({
            id: doc.document.id,
            name: doc.document.name,
          })),
        }
      : summaryMetadata;

    await prisma.view.createMany({
      data: downloadableDocuments.map((doc) => ({
        viewType: "DOCUMENT_VIEW",
        documentId: doc.document.id!,
        linkId,
        dataroomId,
        groupId: groupId ?? null,
        dataroomViewId: viewId,
        viewerEmail: viewerEmail ?? null,
        downloadedAt: new Date(),
        downloadType,
        downloadMetadata,
        viewerId: viewerId ?? null,
        verified,
      })),
      skipDuplicates: true,
    });
  }

  return {
    folderStructure,
    fileKeys,
    folderName: type === "folder" ? rootFolder!.name : undefined,
  };
}

async function sendEmailNotification({
  emailAddress,
  dataroomName,
  jobId,
  teamId,
  dataroomId,
  expiresAt,
  linkId,
}: {
  emailAddress: string;
  dataroomName: string;
  jobId: string;
  teamId: string;
  dataroomId: string;
  expiresAt?: string;
  linkId?: string;
}): Promise<void> {
  try {
    let downloadUrl: string;
    let isViewer = false;

    if (linkId) {
      const link = await prisma.link.findUnique({
        where: { id: linkId },
        select: { id: true },
      });
      downloadUrl = `${process.env.NEXT_PUBLIC_BASE_URL}/view/${link?.id ?? linkId}/downloads`;
      isViewer = true;
    } else {
      downloadUrl = `${process.env.NEXTAUTH_URL}/datarooms/${dataroomId}/documents`;
    }

    await sendDownloadReadyEmail({
      to: emailAddress,
      dataroomName,
      downloadUrl,
      expiresAt,
      isViewer,
    });
  } catch (error) {
    console.error(`Failed to send download ready email for job ${jobId}`, error);
  }
}
