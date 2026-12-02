import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { getPresignClient } from "@/lib/files/presign";

export interface S3KeyInfo {
  bucket: string;
  key: string;
  region: string;
}

const THREE_DAYS_IN_SECONDS = 3 * 24 * 60 * 60;

/**
 * Presigned download URL for a generated ZIP. Signed for the public storage
 * endpoint so browsers can follow it.
 */
export async function generateFreshPresignedUrl(
  _teamId: string,
  s3Key: S3KeyInfo,
  expiresInSeconds: number = THREE_DAYS_IN_SECONDS,
): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: s3Key.bucket,
    Key: s3Key.key,
    ResponseContentDisposition: `attachment; filename="${encodeURIComponent(s3Key.key.split("/").pop() || "download.zip")}"`,
    ResponseCacheControl: "no-cache, no-store, must-revalidate",
  });

  return getSignedUrl(getPresignClient(), command, {
    expiresIn: expiresInSeconds,
  });
}
