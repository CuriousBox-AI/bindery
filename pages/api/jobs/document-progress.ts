import { NextApiRequest, NextApiResponse } from "next";

import { getJobsByTag, summariseJobs } from "@/lib/jobs/status";

/**
 * GET /api/jobs/document-progress?documentVersionId=...
 *
 * Processing progress (conversion / video optimisation) of a document
 * version. Used by the dashboard and by visitors who upload into a
 * dataroom, so it is unauthenticated and returns only state, percentage and
 * a status line — never job payloads or results.
 */
export default async function handle(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { documentVersionId } = req.query;
  if (!documentVersionId || typeof documentVersionId !== "string") {
    return res.status(400).json({ error: "Document version ID is required" });
  }

  const jobs = await getJobsByTag(`version:${documentVersionId}`);
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ ...summariseJobs(jobs), jobCount: jobs.length });
}
