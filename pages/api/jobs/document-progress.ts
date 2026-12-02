import { NextApiRequest, NextApiResponse } from "next";

import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { getServerSession } from "next-auth/next";

import { enforceDocumentMemberScope } from "@/lib/api/rbac/guard";
import { getJobsByTag, summariseJobs } from "@/lib/jobs/status";
import prisma from "@/lib/prisma";
import { CustomUser } from "@/lib/types";

/**
 * GET /api/jobs/document-progress?documentVersionId=...
 *
 * Processing progress (conversion / video optimisation) of a document
 * version. Used by the dashboard; requires a session and membership in the
 * team that owns the version. Returns only state, percentage and a status
 * line — never job payloads or results.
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

  const session = await getServerSession(req, res, authOptions);
  if (!session) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const userId = (session.user as CustomUser).id;

  const version = await prisma.documentVersion.findUnique({
    where: { id: documentVersionId },
    select: { documentId: true, document: { select: { teamId: true } } },
  });
  const teamId = version?.document.teamId;
  const membership = teamId
    ? await prisma.userTeam.findUnique({
        where: { userId_teamId: { userId, teamId } },
        select: { role: true },
      })
    : null;
  if (!version || !teamId || !membership) {
    return res.status(404).json({ error: "Not found" });
  }
  if (
    await enforceDocumentMemberScope({
      userId,
      teamId,
      documentId: version.documentId,
      res,
      role: membership.role,
    })
  ) {
    return;
  }

  const jobs = await getJobsByTag(`version:${documentVersionId}`);
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ ...summariseJobs(jobs), jobCount: jobs.length });
}
