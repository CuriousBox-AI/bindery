import { NextApiRequest, NextApiResponse } from "next";

import { getServerSession } from "next-auth/next";

import { authOptions } from "@/lib/auth/auth-options";
import { getJobStatus } from "@/lib/jobs/status";
import prisma from "@/lib/prisma";
import { CustomUser } from "@/lib/types";

/**
 * GET /api/jobs/:jobRef/status
 *
 * Status of a background job (`jobRef` as returned when it was enqueued).
 * Only members of the job's team can read it.
 */
export default async function handle(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ error: "Method not allowed" });
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { jobRef } = req.query as { jobRef: string };
  const status = await getJobStatus(jobRef);
  if (!status?.teamId) {
    return res.status(404).json({ error: "Job not found" });
  }

  const membership = await prisma.userTeam.findUnique({
    where: {
      userId_teamId: {
        userId: (session.user as CustomUser).id,
        teamId: status.teamId,
      },
    },
    select: { userId: true },
  });
  if (!membership) {
    return res.status(404).json({ error: "Job not found" });
  }

  const { teamId: _teamId, ...publicStatus } = status;
  return res.status(200).json(publicStatus);
}
