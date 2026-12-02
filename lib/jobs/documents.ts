import { videoProcessingMode } from "@/lib/video/processing-plan";

import { enqueue } from "./enqueue";

/**
 * Queue the background processing a new document version needs: page
 * rendering for PDFs, probing/transcoding for videos. Jobs are tagged with
 * `version:<id>` so the UI can follow their progress.
 */
export async function enqueueDocumentProcessing({
  documentId,
  documentVersionId,
  teamId,
  type,
  contentType,
  versionNumber,
}: {
  documentId: string;
  documentVersionId: string;
  teamId: string;
  type: string | null | undefined;
  contentType: string | null | undefined;
  versionNumber?: number;
}) {
  const tags = [`version:${documentVersionId}`, `document:${documentId}`];

  const videoMode = videoProcessingMode({ type, contentType });
  if (videoMode) {
    await enqueue(
      "process-video",
      { documentVersionId, teamId, mode: videoMode },
      { jobId: `video-${documentVersionId}-${videoMode}`, tags },
    );
  }

  if (type === "pdf") {
    await enqueue(
      "convert-pdf",
      { documentId, documentVersionId, teamId, versionNumber },
      { jobId: `pdf-${documentVersionId}`, tags },
    );
  }
}
