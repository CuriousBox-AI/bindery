import { GetObjectCommand } from "@aws-sdk/client-s3";
import { UnrecoverableError } from "bullmq";

import { getTeamS3ClientAndConfig } from "@/lib/files/aws-client";
import { putFileServer } from "@/lib/files/put-file-server";
import prisma from "@/lib/prisma";

import { revalidateDocumentLinks } from "../internal";
import type { JobPayloads } from "../types";
import type { JobContext } from "./context";

/** Pick a render scale that keeps page images sharp but bounded in size. */
function getOptimalScaleFactor(width: number, height: number): number {
  const MAX_PIXEL_DIMENSION = 8000;
  const MAX_TOTAL_PIXELS = 32_000_000;

  // Avoid exactly 3 (mupdf tiling-pattern rendering issue).
  let scaleFactor = width >= 1600 ? 2 : 2.95;

  const scaledWidth = width * scaleFactor;
  const scaledHeight = height * scaleFactor;
  if (
    scaledWidth > MAX_PIXEL_DIMENSION ||
    scaledHeight > MAX_PIXEL_DIMENSION ||
    scaledWidth * scaledHeight > MAX_TOTAL_PIXELS
  ) {
    scaleFactor = Math.min(
      MAX_PIXEL_DIMENSION / width,
      MAX_PIXEL_DIMENSION / height,
      Math.sqrt(MAX_TOTAL_PIXELS / (width * height)),
    );
    scaleFactor = Math.max(1, Math.floor(scaleFactor * 10) / 10);
  }
  return scaleFactor;
}

/** Storage keys look like `<teamId>/<docId>/<file>`; page images go next to it. */
function storageDocId(key: string): string | undefined {
  return key.split("/")[1] || undefined;
}

async function downloadObject(teamId: string, key: string): Promise<Uint8Array> {
  const { client, config } = await getTeamS3ClientAndConfig(teamId);
  const response = await client.send(
    new GetObjectCommand({ Bucket: config.bucket, Key: key }),
  );
  if (!response.Body) throw new Error(`Empty object body for ${key}`);
  return response.Body.transformToByteArray();
}

/**
 * Render every page of a PDF document version to an image, store it next to
 * the original and create DocumentPage rows. Already-converted pages are
 * skipped, so a retried job resumes where it stopped.
 */
export async function convertPdf(
  { documentId, documentVersionId, teamId, versionNumber }: JobPayloads["convert-pdf"],
  ctx: JobContext,
) {
  const mupdf = await import("mupdf");

  await ctx.setProgress(0, "Initializing...");

  const version = await prisma.documentVersion.findUnique({
    where: { id: documentVersionId },
    select: { file: true, storageType: true },
  });
  if (!version) {
    throw new UnrecoverableError("Document version not found");
  }
  if (version.storageType !== "S3_PATH") {
    throw new UnrecoverableError(
      `Unsupported storage type ${version.storageType}`,
    );
  }

  await ctx.setProgress(5, "Downloading document...");
  let pdfData: Uint8Array | null = await downloadObject(teamId, version.file);
  ctx.log("PDF downloaded", {
    sizeMB: (pdfData.byteLength / (1024 * 1024)).toFixed(1),
  });

  await ctx.setProgress(15, "Loading document...");
  let doc: InstanceType<typeof mupdf.PDFDocument>;
  try {
    doc = new mupdf.PDFDocument(pdfData);
  } catch (error) {
    throw new UnrecoverableError(
      `Could not open PDF: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  pdfData = null; // mupdf keeps its own copy

  const numPages = doc.countPages();
  if (numPages < 1) {
    doc.destroy();
    throw new UnrecoverableError("Document has no pages");
  }

  const existing = await prisma.documentPage.findMany({
    where: { versionId: documentVersionId },
    select: { pageNumber: true },
  });
  const donePages = new Set(existing.map((p) => p.pageNumber));
  const docId = storageDocId(version.file);

  await ctx.setProgress(20, "Converting pages...");

  try {
    for (let i = 0; i < numPages; i++) {
      const pageNumber = i + 1;
      const page = doc.loadPage(i);
      try {
        const [ulx, uly, lrx, lry] = page.getBounds();
        const widthInPoints = Math.abs(lrx - ulx);
        const heightInPoints = Math.abs(lry - uly);
        if (widthInPoints <= 0 || heightInPoints <= 0) {
          throw new Error(
            `Invalid page dimensions: ${widthInPoints} × ${heightInPoints}`,
          );
        }

        if (pageNumber === 1) {
          await prisma.documentVersion.update({
            where: { id: documentVersionId },
            data: { isVertical: heightInPoints > widthInPoints },
          });
        }

        if (donePages.has(pageNumber)) continue;

        // Links: internal ones point at a page, external ones at a URL.
        const embeddedLinks = page.getLinks().map((link) => {
          const coords = link.getBounds().join(",");
          if (!link.isExternal()) {
            try {
              const targetPage = doc.resolveLink(link);
              if (targetPage >= 0) {
                return {
                  href: `#page=${targetPage + 1}`,
                  coords,
                  isInternal: true,
                  targetPage: targetPage + 1,
                };
              }
            } catch {
              // unresolvable internal link
            }
            return { href: "", coords, isInternal: true };
          }
          return { href: link.getURI(), coords, isInternal: false };
        });

        let scaleFactor = getOptimalScaleFactor(widthInPoints, heightInPoints);
        let pixmap;
        try {
          pixmap = page.toPixmap(
            mupdf.Matrix.scale(scaleFactor, scaleFactor),
            mupdf.ColorSpace.DeviceRGB,
            false,
            true,
          );
        } catch {
          scaleFactor = Math.max(1, scaleFactor * 0.5);
          pixmap = page.toPixmap(
            mupdf.Matrix.scale(scaleFactor, scaleFactor),
            mupdf.ColorSpace.DeviceRGB,
            false,
            true,
          );
        }

        // Store whichever encoding is smaller.
        const png = pixmap.asPNG();
        const jpeg = pixmap.asJPEG(80, false);
        const [bytes, format] =
          png.byteLength < jpeg.byteLength
            ? [png, "png" as const]
            : [jpeg, "jpeg" as const];
        pixmap.destroy();

        const { type, data } = await putFileServer({
          file: {
            name: `page-${pageNumber}.${format}`,
            type: `image/${format}`,
            buffer: Buffer.from(bytes),
          },
          teamId,
          docId,
        });
        if (!type || !data) {
          throw new Error(`Failed to upload page ${pageNumber}`);
        }

        await prisma.documentPage.upsert({
          where: {
            pageNumber_versionId: { pageNumber, versionId: documentVersionId },
          },
          update: {},
          create: {
            versionId: documentVersionId,
            pageNumber,
            file: data,
            storageType: type,
            pageLinks: embeddedLinks,
            metadata: {
              originalWidth: widthInPoints,
              originalHeight: heightInPoints,
              width: widthInPoints * scaleFactor,
              height: heightInPoints * scaleFactor,
              scaleFactor,
            },
          },
        });
      } finally {
        page.destroy();
      }

      await ctx.setProgress(
        20 + Math.round((pageNumber / numPages) * 70),
        `${pageNumber} / ${numPages} pages processed`,
      );
    }
  } finally {
    doc.destroy();
  }

  await ctx.setProgress(90, "Enabling pages...");
  await prisma.documentVersion.update({
    where: { id: documentVersionId },
    data: { numPages, hasPages: true, isPrimary: true },
  });
  if (versionNumber) {
    await prisma.documentVersion.updateMany({
      where: { documentId, versionNumber: { not: versionNumber } },
      data: { isPrimary: false },
    });
  }

  await ctx.setProgress(95, "Revalidating link...");
  await revalidateDocumentLinks(documentId);

  await ctx.setProgress(100, "Processing complete");
  return { totalPages: numPages };
}
