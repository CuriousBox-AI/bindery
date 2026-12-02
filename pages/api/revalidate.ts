import { NextApiRequest, NextApiResponse } from "next";

import prisma from "@/lib/prisma";
import { isValidSecret } from "@/lib/security/secret";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "GET") {
    return res.status(405).json({ message: "Method not allowed" });
  }

  // Check for secret to confirm this is a valid request
  if (!isValidSecret(req.query.secret, process.env.REVALIDATE_TOKEN)) {
    return res.status(401).json({ message: "Invalid token" });
  }

  const { linkId, documentId, teamId } = req.query as {
    linkId?: string;
    documentId?: string;
    teamId?: string;
  };

  try {
    const linkIds: string[] = [];
    if (linkId) linkIds.push(linkId);

    if (documentId) {
      const links = await prisma.link.findMany({
        where: { documentId },
        select: { id: true },
      });
      linkIds.push(...links.map((link) => link.id));
    }

    if (teamId) {
      const links = await prisma.link.findMany({
        where: { teamId, isArchived: false, deletedAt: null },
        select: { id: true },
      });
      linkIds.push(...links.map((link) => link.id));
    }

    for (const id of Array.from(new Set(linkIds))) {
      await res.revalidate(`/view/${id}`);
    }

    return res.json({ revalidated: true });
  } catch (err) {
    // If there was an error, Next.js will continue
    // to show the last successfully generated page
    console.error("Error during revalidation:", err);
    return res.status(500).send("Error revalidating");
  }
}
