type FileSizeLimits = {
  video: number;
  document: number;
  image: number;
  excel: number;
  maxFiles: number;
  maxPages: number;
};

/**
 * Upload limits for a self-hosted deployment (sizes in MB). Every team gets
 * the same limits. The legacy options argument is accepted and ignored so
 * existing callers keep working.
 */
const SELF_HOSTED_LIMITS: FileSizeLimits = {
  video: 2048,
  document: 500,
  image: 100,
  excel: 100,
  maxFiles: 500,
  maxPages: 1000,
};

export function getFileSizeLimits(_options?: unknown): FileSizeLimits {
  return { ...SELF_HOSTED_LIMITS };
}

// Helper function to get size limit for a specific file type
export function getFileSizeLimit(
  fileType: string,
  limits: FileSizeLimits,
): number {
  if (fileType.startsWith("video/")) {
    return limits.video;
  }
  if (fileType.startsWith("image/")) {
    return limits.image;
  }
  if (
    fileType.startsWith(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ) ||
    fileType.startsWith("application/vnd.ms-excel") ||
    fileType.startsWith("application/vnd.oasis.opendocument.spreadsheet")
  ) {
    return limits.excel;
  }
  return limits.document;
}
