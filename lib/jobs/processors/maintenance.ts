import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";

import { pruneAnalytics } from "@/lib/analytics-store";
import { processDataroomDigest } from "@/lib/emails/process-dataroom-digest";
import { getS3Client } from "@/lib/files/aws-client";
import { jobStore } from "@/lib/redis-job-store";
import { getStorageConfig } from "@/lib/storage/config";

import type { JobPayloads } from "../types";
import type { JobContext } from "./context";
import { BULK_DOWNLOAD_PREFIX, DOWNLOAD_RETENTION_MS } from "./bulk-download";

/** Send daily/weekly dataroom digest emails queued by change notifications. */
export async function runDataroomDigest(
  { frequency }: JobPayloads["dataroom-digest"],
  ctx: JobContext,
) {
  const result = await processDataroomDigest(frequency);
  ctx.log(`Dataroom ${frequency} digest processed`, result as any);
  return result;
}

/**
 * Delete expired export CSVs and bulk-download ZIPs from storage.
 * Both expire after three days, together with their job records.
 */
export async function cleanupExpiredExports(
  _payload: JobPayloads["cleanup-expired-exports"],
  ctx: JobContext,
) {
  const client = getS3Client();
  const { bucket } = getStorageConfig();

  // 1. Export CSVs scheduled for cleanup by the export job store.
  const items = await jobStore.getFilesForCleanup();
  let deletedExports = 0;
  for (const item of items) {
    try {
      if (item.key && !item.key.startsWith("http")) {
        await client.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: [{ Key: item.key }], Quiet: true },
          }),
        );
      }
      await jobStore.removeFromCleanupQueue(item);
      deletedExports++;
    } catch (error) {
      ctx.log("Failed to delete export file", {
        key: item.key,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  // 2. Bulk-download ZIPs older than the retention window.
  const cutoff = Date.now() - DOWNLOAD_RETENTION_MS;
  let deletedZips = 0;
  let continuationToken: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: `${BULK_DOWNLOAD_PREFIX}/`,
        ContinuationToken: continuationToken,
      }),
    );
    const expired = (page.Contents ?? []).filter(
      (obj) => obj.Key && obj.LastModified && obj.LastModified.getTime() < cutoff,
    );
    if (expired.length > 0) {
      await client.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: {
            Objects: expired.map((obj) => ({ Key: obj.Key! })),
            Quiet: true,
          },
        }),
      );
      deletedZips += expired.length;
    }
    continuationToken = page.IsTruncated
      ? page.NextContinuationToken
      : undefined;
  } while (continuationToken);

  ctx.log("Cleanup completed", { deletedExports, deletedZips });
  return { deletedExports, deletedZips };
}

/** Apply the analytics retention policy (ANALYTICS_RETENTION_DAYS). */
export async function runPruneAnalytics(
  _payload: JobPayloads["prune-analytics"],
  ctx: JobContext,
) {
  const result = await pruneAnalytics();
  ctx.log("Analytics prune finished", result as any);
  return result;
}
