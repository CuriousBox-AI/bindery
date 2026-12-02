/**
 * Storage configuration for a self-hosted deployment.
 *
 * Bindery uses a single S3-compatible bucket (MinIO, AWS S3, Cloudflare R2,
 * Backblaze B2, ...) configured entirely from environment variables.
 */
export type StorageConfig = {
  bucket: string;
  region: string;
  /** Custom endpoint for S3-compatible providers, e.g. http://minio:9000 */
  endpoint?: string;
  /** Use path-style URLs (required by MinIO and most self-hosted providers) */
  forcePathStyle: boolean;
  accessKeyId: string;
  secretAccessKey: string;
};

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value;
}

let cached: StorageConfig | null = null;

export function getStorageConfig(): StorageConfig {
  if (cached) return cached;
  const endpoint = process.env.NEXT_PRIVATE_UPLOAD_ENDPOINT || undefined;
  cached = {
    bucket: required("NEXT_PRIVATE_UPLOAD_BUCKET"),
    region: process.env.NEXT_PRIVATE_UPLOAD_REGION || "us-east-1",
    endpoint,
    // Default to path-style whenever a custom endpoint is configured.
    forcePathStyle:
      (process.env.NEXT_PRIVATE_UPLOAD_FORCE_PATH_STYLE ??
        (endpoint ? "true" : "false")) === "true",
    accessKeyId: required("NEXT_PRIVATE_UPLOAD_ACCESS_KEY_ID"),
    secretAccessKey: required("NEXT_PRIVATE_UPLOAD_SECRET_ACCESS_KEY"),
  };
  return cached;
}

/**
 * Kept as an async, team-scoped accessor so call sites stay independent of
 * how storage is resolved. All teams share the same bucket.
 */
export async function getTeamStorageConfigById(
  _teamId: string,
): Promise<StorageConfig> {
  return getStorageConfig();
}

/**
 * Shared S3 client options. Recent AWS SDKs add checksum parameters to every
 * request by default; many S3-compatible servers (SeaweedFS, Garage, older
 * MinIO, R2) reject those signatures, so only send checksums when required.
 */
export const s3CompatibilityOptions = {
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
} as const;
