import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import path from "node:path";

import { getS3Client } from "@/lib/files/aws-client";
import { newId } from "@/lib/id-helper";
import { getStorageConfig } from "@/lib/storage/config";
import { safeSlugify } from "@/lib/utils";

/**
 * Public assets (link preview images, favicons, avatars) are stored in the
 * bucket under this prefix and served by `/api/file/public/[...key]`, so
 * they get stable URLs on the app's own domain.
 */
export const PUBLIC_ASSET_PREFIX = "public-assets";

export const PUBLIC_ASSET_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/ico",
];

function publicAssetUrl(key: string) {
  const base = process.env.NEXT_PUBLIC_BASE_URL ?? "";
  return `${base}/api/file/public/${key.slice(PUBLIC_ASSET_PREFIX.length + 1)}`;
}

export async function putPublicAsset({
  buffer,
  contentType,
  fileName,
}: {
  buffer: Buffer;
  contentType: string;
  fileName: string;
}): Promise<string> {
  if (!PUBLIC_ASSET_CONTENT_TYPES.includes(contentType)) {
    throw new Error(`Unsupported image type: ${contentType}`);
  }

  const { name, ext } = path.parse(fileName);
  const key = `${PUBLIC_ASSET_PREFIX}/${newId("asset")}/${safeSlugify(name) || "image"}${ext}`;

  await getS3Client().send(
    new PutObjectCommand({
      Bucket: getStorageConfig().bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    }),
  );

  return publicAssetUrl(key);
}

export async function getPublicAsset(relativeKey: string) {
  if (relativeKey.includes("..") || relativeKey.includes("\0")) return null;
  try {
    return await getS3Client().send(
      new GetObjectCommand({
        Bucket: getStorageConfig().bucket,
        Key: `${PUBLIC_ASSET_PREFIX}/${relativeKey}`,
      }),
    );
  } catch {
    return null;
  }
}
