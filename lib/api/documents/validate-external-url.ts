import { DocumentError } from "@/lib/errorHandler";
import {
  isTeamStoragePath,
  validateUrlSecurity,
} from "@/lib/zod/url-validation";

/**
 * Validates the external URL backing a `link` document: it must be a
 * well-formed HTTPS URL that doesn't target internal resources. Throws a
 * DocumentError (HTTP 400) on failure. Shared by document creation
 * (processDocument) and version creation so the two paths can't drift.
 */
export async function validateExternalDocumentUrl({
  type,
  key,
  teamId,
}: {
  type: string;
  key: string;
  teamId: string;
}): Promise<void> {
  if (type !== "link") {
    // Uploaded files are stored under `<teamId>/...`; refuse keys pointing at
    // another team's objects.
    if (!isTeamStoragePath(key, teamId)) {
      throw new DocumentError("Invalid file path for this team.");
    }
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(key);
  } catch {
    throw new DocumentError("Invalid URL format for link document.");
  }

  if (parsed.protocol !== "https:" || !validateUrlSecurity(key)) {
    throw new DocumentError("Invalid URL format for link document.");
  }
}
