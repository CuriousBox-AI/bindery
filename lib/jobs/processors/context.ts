import type { JobProgress } from "../types";

/** What a processor gets besides its payload. */
export type JobContext = {
  jobId: string;
  attempt: number;
  setProgress: (progress: number, text: string) => Promise<void>;
  /** Persist an updated payload, so a retry sees it. */
  updateData: (data: unknown) => Promise<void>;
  log: (message: string, meta?: Record<string, unknown>) => void;
};

export function noopContext(jobId = "inline"): JobContext {
  return {
    jobId,
    attempt: 1,
    setProgress: async () => {},
    updateData: async () => {},
    log: (message, meta) => console.log(`[job ${jobId}] ${message}`, meta ?? ""),
  };
}

export type { JobProgress };
