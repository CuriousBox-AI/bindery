import { NextApiRequest, NextApiResponse } from "next";

import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { getServerSession } from "next-auth/next";

import { enforceDocumentMemberScope } from "@/lib/api/rbac/guard";
import prisma from "@/lib/prisma";
import { CustomUser } from "@/lib/types";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const session = await getServerSession(req, res, authOptions);
  if (!session) {
    return res.status(401).end("Unauthorized");
  }
  const userId = (session.user as CustomUser).id;

  const { teamId, documentVersionId } = req.query as {
    teamId: string;
    documentVersionId: string;
  };

  const membership = await prisma.userTeam.findUnique({
    where: { userId_teamId: { userId, teamId } },
    select: { role: true },
  });
  if (!membership) {
    return res.status(401).end("Unauthorized");
  }

  const documentVersion = await prisma.documentVersion.findFirst({
    where: { id: documentVersionId, document: { teamId } },
    select: {
      documentId: true,
      numPages: true,
      hasPages: true,
      _count: { select: { pages: true } },
    },
  });

  if (!documentVersion) {
    return res.status(404).end();
  }

  if (
    await enforceDocumentMemberScope({
      userId,
      teamId,
      documentId: documentVersion.documentId,
      res,
      role: membership.role,
    })
  ) {
    return;
  }

  const status = {
    currentPageCount: documentVersion._count.pages,
    totalPages: documentVersion.numPages,
    hasPages: documentVersion.hasPages,
  };

  res.status(200).json(status);
}
