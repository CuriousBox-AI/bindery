import { NextApiRequest, NextApiResponse } from "next";

import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { getServerSession } from "next-auth/next";

import { assertDocumentAccess } from "@/lib/api/rbac/entitlements";
import { isDataroomScopedRole } from "@/lib/api/rbac/permissions";
import { errorhandler } from "@/lib/errorHandler";
import { presignGetUrl } from "@/lib/files/presign";
import prisma from "@/lib/prisma";
import { CustomUser } from "@/lib/types";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    return res.status(405).end("Method Not Allowed");
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  const { key, expiresIn, responseContentDisposition } = req.body as {
    key: string;
    expiresIn?: number;
    responseContentDisposition?: string;
  };

  if (!key) {
    return res.status(400).json({ message: "Key is required" });
  }

  // Extract teamId from key (format: teamId/docId/filename)
  const teamId = key.split("/")[0];
  if (!teamId) {
    return res.status(400).json({ message: "Invalid key format" });
  }

  // Check if user belongs to the team that owns the file
  try {
    const userId = (session.user as CustomUser).id;
    const membership = await prisma.userTeam.findUnique({
      where: { userId_teamId: { userId, teamId } },
      select: { role: true },
    });

    if (!membership) {
      return res
        .status(403)
        .json({ message: "Forbidden: You are not a member of this team" });
    }

    // Dataroom-scoped members may only read files of documents in their
    // assigned rooms. Keys are `<teamId>/<docId>/...`; resolve the document
    // that owns this upload folder and check access to it.
    if (isDataroomScopedRole(membership.role)) {
      const [, uploadId] = key.split("/");
      const prefix = `${teamId}/${uploadId}/`;
      const version = uploadId
        ? await prisma.documentVersion.findFirst({
            where: {
              document: { teamId },
              OR: [
                { file: { startsWith: prefix } },
                { originalFile: { startsWith: prefix } },
              ],
            },
            select: { documentId: true },
          })
        : null;
      const allowed =
        !!version &&
        (await assertDocumentAccess({
          role: membership.role,
          userId,
          teamId,
          documentId: version.documentId,
        }));
      if (!allowed) {
        return res
          .status(403)
          .json({ message: "Forbidden: You do not have access to this file" });
      }
    }
  } catch (error) {
    return errorhandler(error, res);
  }

  try {
    const url = await presignGetUrl(key, {
      expiresIn,
      responseContentDisposition,
    });
    return res.status(200).json({ url });
  } catch (error) {
    return errorhandler(error, res);
  }
}
