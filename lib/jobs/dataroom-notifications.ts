import { getJobsConnection } from "./connection";
import { enqueue, safeJobId } from "./enqueue";
import { getQueue } from "./queues";

/** Notifications go out once uploads have been quiet for this long. */
const DEBOUNCE_MS = 10 * 60 * 1000;

const pendingKey = (dataroomId: string, senderUserId: string | null) =>
  `bindery:dataroom-change:${dataroomId}:${senderUserId ?? "system"}`;

/**
 * Schedule a "new documents" notification for a dataroom. Uploads by the
 * same user are batched: every new document is added to a pending set and
 * the delayed notification job is pushed back, so viewers get one email per
 * batch instead of one per file.
 */
export async function scheduleDataroomChangeNotification({
  dataroomId,
  dataroomDocumentId,
  senderUserId,
  teamId,
}: {
  dataroomId: string;
  dataroomDocumentId: string;
  senderUserId: string | null;
  teamId: string;
}) {
  const key = pendingKey(dataroomId, senderUserId);
  await getJobsConnection()
    .multi()
    .sadd(key, dataroomDocumentId)
    .expire(key, 24 * 3600)
    .exec();

  let jobId = safeJobId(
    `dataroom-change-${dataroomId}-${senderUserId ?? "system"}`,
  );
  const existing = await getQueue("notifications").getJob(jobId);
  if (existing) {
    const state = await existing.getState();
    if (state === "delayed") {
      await existing.changeDelay(DEBOUNCE_MS);
      return;
    }
    if (state === "completed" || state === "failed") {
      await existing.remove();
    } else {
      // Already running: start a new batch alongside it.
      jobId = `${jobId}-${Date.now()}`;
    }
  }

  await enqueue(
    "dataroom-change-notification",
    { dataroomId, dataroomDocumentIds: [], senderUserId, teamId },
    { jobId, delay: DEBOUNCE_MS },
  );
}

/** Atomically read and clear the documents batched for a notification. */
export async function takePendingDataroomDocumentIds(
  dataroomId: string,
  senderUserId: string | null,
): Promise<string[]> {
  const key = pendingKey(dataroomId, senderUserId);
  const results = await getJobsConnection().multi().smembers(key).del(key).exec();
  const members = results?.[0]?.[1];
  return Array.isArray(members) ? (members as string[]) : [];
}
