import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { ONE_HOUR, ONE_SECOND, TWO_MINUTES } from "@/lib/constants";
import { getStorageConfig, s3CompatibilityOptions } from "@/lib/storage/config";

let presignClient: S3Client | null = null;

/**
 * S3 client used only for generating presigned URLs that browsers follow.
 *
 * The app talks to storage over the internal endpoint (e.g. http://minio:9000
 * inside Docker), but a presigned URL's signature covers its host, so it must
 * be signed for the address browsers can reach. Set
 * NEXT_PRIVATE_UPLOAD_PUBLIC_ENDPOINT (e.g. https://files.example.com) when the
 * two differ.
 */
export function getPresignClient(): S3Client {
  if (presignClient) return presignClient;
  const config = getStorageConfig();
  presignClient = new S3Client({
    ...s3CompatibilityOptions,
    endpoint: process.env.NEXT_PRIVATE_UPLOAD_PUBLIC_ENDPOINT || config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
  return presignClient;
}

/** Presigned GET URL for a stored object. `expiresIn` is in ms, capped at 1h. */
export async function presignGetUrl(
  key: string,
  {
    expiresIn,
    responseContentDisposition,
  }: { expiresIn?: number; responseContentDisposition?: string } = {},
): Promise<string> {
  const expiration = Math.min(expiresIn || TWO_MINUTES, ONE_HOUR);
  return getSignedUrl(
    getPresignClient(),
    new GetObjectCommand({
      Bucket: getStorageConfig().bucket,
      Key: key,
      ...(responseContentDisposition && {
        ResponseContentDisposition: responseContentDisposition,
      }),
    }),
    { expiresIn: Math.floor(expiration / ONE_SECOND) },
  );
}
