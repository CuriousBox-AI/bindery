import { internalAppUrl } from "@/lib/utils/internal-app-url";

/** Ask the app to revalidate the cached viewer pages of a document. */
export async function revalidateDocumentLinks(documentId: string) {
  try {
    await fetch(
      `${internalAppUrl()}/api/revalidate?secret=${process.env.REVALIDATE_TOKEN}&documentId=${documentId}`,
    );
  } catch (error) {
    console.warn(`Revalidation failed for document ${documentId}`, error);
  }
}
