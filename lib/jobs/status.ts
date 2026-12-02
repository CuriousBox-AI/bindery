import type { Job } from "bullmq";

import { getJobsConnection } from "./connection";
import { parseJobRef, tagKey, toJobRef } from "./enqueue";
import { getQueue, type QueueName } from "./queues";
import type { JobProgress, JobState } from "./types";

export type JobStatus = {
  ref: string;
  name: string;
  state: JobState;
  progress: number;
  text: string;
  /** Present for jobs whose payload carries a teamId. */
  teamId?: string;
  result?: unknown;
  error?: string;
  createdAt: number;
  finishedAt?: number;
};

function normaliseState(state: string): JobState {
  switch (state) {
    case "active":
      return "EXECUTING";
    case "completed":
      return "COMPLETED";
    case "failed":
      return "FAILED";
    default:
      // waiting, delayed, prioritized, waiting-children, unknown
      return "QUEUED";
  }
}

function readProgress(job: Job): JobProgress | null {
  const p = job.progress as unknown;
  if (p && typeof p === "object" && "progress" in p && "text" in p) {
    return p as JobProgress;
  }
  if (typeof p === "number") return { progress: p, text: "" };
  return null;
}

async function toStatus(queue: QueueName, job: Job): Promise<JobStatus> {
  const state = normaliseState(await job.getState());
  const progress = readProgress(job);
  return {
    ref: toJobRef(queue, job.id as string),
    name: job.name,
    state,
    progress: state === "COMPLETED" ? 100 : (progress?.progress ?? 0),
    text:
      state === "FAILED"
        ? progress?.text || job.failedReason || "Processing failed"
        : state === "COMPLETED"
          ? "Processing complete"
          : (progress?.text ?? ""),
    teamId: (job.data as { teamId?: string } | undefined)?.teamId,
    result: job.returnvalue ?? undefined,
    error: state === "FAILED" ? job.failedReason : undefined,
    createdAt: job.timestamp,
    finishedAt: job.finishedOn,
  };
}

export async function getJobStatus(ref: string): Promise<JobStatus | null> {
  const parsed = parseJobRef(ref);
  if (!parsed) return null;
  const job = await getQueue(parsed.queue).getJob(parsed.id);
  if (!job) return null;
  return toStatus(parsed.queue, job);
}

/** Most recent jobs carrying `tag`, newest first. */
export async function getJobsByTag(tag: string): Promise<JobStatus[]> {
  const refs = await getJobsConnection().lrange(tagKey(tag), 0, -1);
  const statuses = await Promise.all(refs.map((ref) => getJobStatus(ref)));
  return statuses.filter((s): s is JobStatus => s !== null);
}

/**
 * Collapse several jobs for one subject (e.g. a document version) into one
 * status: an active job wins, then a failure, then "all completed".
 */
export function summariseJobs(jobs: JobStatus[]): {
  state: JobState;
  progress: number;
  text: string;
} {
  const active = jobs.find(
    (j) => j.state === "EXECUTING" || j.state === "QUEUED",
  );
  if (active) {
    return { state: active.state, progress: active.progress, text: active.text };
  }
  const failed = jobs.find((j) => j.state === "FAILED");
  if (failed) {
    return { state: "FAILED", progress: failed.progress, text: failed.text };
  }
  if (jobs.length > 0) {
    return { state: "COMPLETED", progress: 100, text: "Processing complete" };
  }
  return { state: "QUEUED", progress: 0, text: "Initializing..." };
}
