import type { NextApiRequest, NextApiResponse } from "next";

import { getServerSession } from "next-auth/next";

import { putPublicAsset } from "@/lib/files/public-assets";

import { authOptions } from "../auth/[...nextauth]";

export const config = {
  api: { bodyParser: false },
};

const uploadConfig = {
  profile: {
    allowedContentTypes: ["image/png", "image/jpeg", "image/jpg"],
    maximumSizeInBytes: 2 * 1024 * 1024, // 2MB
  },
  assets: {
    allowedContentTypes: [
      "image/png",
      "image/jpeg",
      "image/jpg",
      "image/svg+xml",
      "image/x-icon",
      "image/ico",
    ],
    maximumSizeInBytes: 5 * 1024 * 1024, // 5MB
  },
};

async function readBody(req: NextApiRequest, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("File too large");
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

// POST /api/file/image-upload?type=profile|assets&name=<file name>
// Body: raw file bytes, Content-Type: the image MIME type.
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).end();
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const type = Array.isArray(req.query.type) ? req.query.type[0] : req.query.type;
  if (!type || !(type in uploadConfig)) {
    return res.status(400).json({ error: "Invalid upload type specified." });
  }
  const { allowedContentTypes, maximumSizeInBytes } =
    uploadConfig[type as keyof typeof uploadConfig];

  const contentType = (req.headers["content-type"] ?? "").split(";")[0].trim();
  if (!allowedContentTypes.includes(contentType)) {
    return res.status(415).json({ error: "Unsupported file type." });
  }

  const name = Array.isArray(req.query.name) ? req.query.name[0] : req.query.name;

  try {
    const buffer = await readBody(req, maximumSizeInBytes);
    const url = await putPublicAsset({
      buffer,
      contentType,
      fileName: name || "image",
    });
    return res.status(200).json({ url });
  } catch (error) {
    return res.status(400).json({ error: (error as Error).message });
  }
}
