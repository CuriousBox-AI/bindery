import { NextApiRequest, NextApiResponse } from "next";

import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { getServerSession } from "next-auth/next";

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
    const team = await prisma.team.findUnique({
      where: {
        id: teamId,
        users: {
          some: {
            userId: (session.user as CustomUser).id,
          },
        },
      },
    });

    if (!team) {
      return res
        .status(403)
        .json({ message: "Forbidden: You are not a member of this team" });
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
