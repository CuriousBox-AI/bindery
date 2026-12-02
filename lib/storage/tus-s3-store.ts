import { S3Store } from "@tus/s3-store";

import { getStorageConfig, s3CompatibilityOptions } from "@/lib/storage/config";

/** tus datastore backed by the configured S3-compatible bucket. */
export function createTusS3Store() {
  const config = getStorageConfig();
  return new S3Store({
    partSize: 8 * 1024 * 1024, // 8 MiB parts
    s3ClientConfig: {
      ...s3CompatibilityOptions,
      bucket: config.bucket,
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    },
  });
}
