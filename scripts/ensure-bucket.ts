/**
 * Creates the storage bucket on first start and allows the app origin to
 * upload/download directly from the browser (presigned URLs).
 */
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
} from "@aws-sdk/client-s3";

import { createS3Client } from "@/lib/files/aws-client";
import { getStorageConfig } from "@/lib/storage/config";

async function main() {
  const config = getStorageConfig();
  const client = createS3Client(config);

  for (let attempt = 1; ; attempt++) {
    try {
      await client.send(new HeadBucketCommand({ Bucket: config.bucket }));
      console.log(`Bucket "${config.bucket}" exists.`);
      break;
    } catch (error: any) {
      const status = error?.$metadata?.httpStatusCode;
      if (status === 404 || error?.name === "NotFound") {
        await client.send(new CreateBucketCommand({ Bucket: config.bucket }));
        console.log(`Created bucket "${config.bucket}".`);
        break;
      }
      if (attempt >= 30) throw error;
      console.log(`Storage not reachable yet (${error?.name}); retrying…`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  const origin = process.env.NEXT_PUBLIC_BASE_URL;
  if (origin) {
    try {
      await client.send(
        new PutBucketCorsCommand({
          Bucket: config.bucket,
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedOrigins: [origin],
                AllowedMethods: ["GET", "PUT", "POST", "HEAD"],
                AllowedHeaders: ["*"],
                ExposeHeaders: ["ETag"],
                MaxAgeSeconds: 3600,
              },
            ],
          },
        }),
      );
    } catch (error: any) {
      // Some S3-compatible servers allow all origins by default and don't
      // implement bucket CORS; that's fine.
      console.log(`Skipping bucket CORS: ${error?.name ?? error}`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
