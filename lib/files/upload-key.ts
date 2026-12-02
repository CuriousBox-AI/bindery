import prisma from "@/lib/prisma";

// Matches ids produced by `newId("doc")`.
const UPLOAD_DOC_ID_PATTERN = /^doc_[a-zA-Z0-9]+$/;

/**
 * Whether `docId` may be used as the folder for a new upload under `teamId`.
 * Upload URLs are signed for `<teamId>/<docId>/<file>`, so a client-chosen
 * `docId` that is already referenced by a document would let the caller
 * overwrite that document's stored file. Only fresh, well-formed ids pass.
 */
export async function isFreshUploadDocId(
  teamId: string,
  docId: string,
): Promise<boolean> {
  if (typeof docId !== "string" || !UPLOAD_DOC_ID_PATTERN.test(docId)) {
    return false;
  }

  const prefix = `${teamId}/${docId}/`;
  const existing = await prisma.documentVersion.findFirst({
    where: {
      OR: [
        { file: { startsWith: prefix } },
        { originalFile: { startsWith: prefix } },
      ],
    },
    select: { id: true },
  });
  if (existing) return false;

  const existingDocument = await prisma.document.findFirst({
    where: {
      teamId,
      OR: [
        { file: { startsWith: prefix } },
        { originalFile: { startsWith: prefix } },
      ],
    },
    select: { id: true },
  });
  return !existingDocument;
}
