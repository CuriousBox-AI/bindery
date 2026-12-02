"use client";

import useSWR from "swr";

import type { JobState } from "@/lib/jobs/types";
import { fetcher } from "@/lib/utils";

interface IDocumentProgressStatus {
  state: JobState;
  progress: number;
  text: string;
}

type ProgressResponse = IDocumentProgressStatus & { jobCount: number };

const ACTIVE_STATES: JobState[] = ["QUEUED", "EXECUTING"];

/**
 * Processing status of a document version, polled from the background job
 * queue while work is queued or running.
 */
export function useDocumentProgressStatus(
  documentVersionId: string | undefined | null,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const { data, error } = useSWR<ProgressResponse>(
    enabled && documentVersionId
      ? `/api/jobs/document-progress?documentVersionId=${documentVersionId}`
      : null,
    fetcher,
    {
      refreshInterval: (latest) =>
        !latest || ACTIVE_STATES.includes(latest.state) ? 1500 : 0,
      revalidateOnFocus: false,
      dedupingInterval: 1000,
    },
  );

  const status: IDocumentProgressStatus = data
    ? { state: data.state, progress: data.progress, text: data.text }
    : { state: "QUEUED", progress: 0, text: "Initializing..." };

  return { status, error: error as Error | undefined };
}
