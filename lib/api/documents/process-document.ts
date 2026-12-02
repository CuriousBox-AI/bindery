import { validateExternalDocumentUrl } from "@/lib/api/documents/validate-external-url";
import { DocumentData } from "@/lib/documents/create-document";
import { getFeatureFlags } from "@/lib/featureFlags";
import { enqueueDocumentProcessing } from "@/lib/jobs/documents";
import prisma from "@/lib/prisma";
import { getExtension } from "@/lib/utils";
import { isMarkdownFile } from "@/lib/utils/get-content-type";
import { sendDocumentCreatedWebhook } from "@/lib/webhook/triggers/document-created";
import { sendLinkCreatedWebhook } from "@/lib/webhook/triggers/link-created";

type ProcessDocumentParams = {
  documentData: DocumentData;
  teamId: string;
  userId?: string;
  folderPathName?: string;
  folderId?: string | null;
  createLink?: boolean;
};

export const processDocument = async ({
  documentData,
  teamId,
  userId,
  folderPathName,
  folderId,
  createLink = false,
}: ProcessDocumentParams) => {
  const {
    name,
    key,
    storageType,
    contentType,
    supportedFileType,
    fileSize,
    numPages,
  } = documentData;

  // Get passed type property or alternatively, the file extension and save it as the type
  const type = supportedFileType || getExtension(name);

  if (type === "html") {
    const featureFlags = await getFeatureFlags({ teamId });
    if (!featureFlags.htmlDocuments) {
      throw new Error("HTML documents are not enabled for this team.");
    }
  }

  // For notion/link documents, validate the external URL (Notion page must be
  // public; link URLs must be well-formed and not blocked). No-op otherwise.
  await validateExternalDocumentUrl({ type, key, teamId });

  // `folderId` (resolved by callers like the public v1 API) wins over the
  // path-based lookup; the path lookup remains for the dashboard upload flow
  // which still passes `folderPathName` referring to a pre-existing folder.
  const folder = folderId
    ? { id: folderId }
    : folderPathName
      ? await prisma.folder.findUnique({
          where: {
            teamId_path: {
              teamId,
              path: "/" + folderPathName,
            },
          },
          select: { id: true },
        })
      : null;

  const isDownloadOnlyByExtension =
    /\.(log|err|prj|jgw|tif|tiff|ecw|bak|xlsb|sav|shp|shx|dbf|sbn|sbx|qix|cpg)$/i.test(
      name,
    );

  const isMarkdown = isMarkdownFile({ name, contentType });

  // determine if the document is download only
  const isDownloadOnly =
    type === "zip" ||
    type === "map" ||
    type === "email" ||
    type === "other" ||
    contentType === "text/tab-separated-values" ||
    type === "cad" ||
    isMarkdown ||
    isDownloadOnlyByExtension;

  // Save data to the database
  const document = await prisma.document.create({
    data: {
      name: name,
      numPages: numPages,
      file: key,
      originalFile: key,
      contentType: contentType,
      type: type,
      storageType,
      ownerId: userId,
      teamId: teamId,
      downloadOnly: isDownloadOnly,
      ...(createLink && {
        links: {
          create: {
            teamId,
            ownerId: userId,
          },
        },
      }),
      versions: {
        create: {
          file: key,
          originalFile: key,
          contentType: contentType,
          type: type,
          storageType,
          numPages: numPages,
          isPrimary: true,
          versionNumber: 1,
          fileSize: fileSize,
        },
      },
      folderId: folder?.id ?? null,
    },
    include: {
      links: true,
      versions: true,
    },
  });

  await enqueueDocumentProcessing({
    documentId: document.id,
    documentVersionId: document.versions[0].id,
    teamId,
    type,
    contentType,
  });

  // Send webhooks
  await Promise.all([
    sendDocumentCreatedWebhook({
      teamId,
      data: {
        document_id: document.id,
      },
    }),
    createLink &&
      sendLinkCreatedWebhook({
        teamId,
        data: {
          document_id: document.id,
          link_id: document.links[0].id,
        },
      }),
  ]);

  return document;
};
