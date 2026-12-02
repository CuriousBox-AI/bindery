import type { NextApiRequest, NextApiResponse } from "next";

import { Readable } from "node:stream";

import { getPublicAsset } from "@/lib/files/public-assets";

// GET /api/file/public/:key – serve a public asset (preview image, favicon, avatar)
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", ["GET", "HEAD"]);
    return res.status(405).end();
  }

  const segments = req.query.key;
  const key = Array.isArray(segments) ? segments.join("/") : segments;
  if (!key) return res.status(404).end();

  const object = await getPublicAsset(key);
  if (!object?.Body) return res.status(404).end();

  if (object.ContentType) res.setHeader("Content-Type", object.ContentType);
  if (object.ContentLength !== undefined) {
    res.setHeader("Content-Length", object.ContentLength);
  }
  // Asset keys are unique and never overwritten.
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.setHeader("X-Content-Type-Options", "nosniff");
  // SVGs are served as images, never as active documents.
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");

  if (req.method === "HEAD") return res.status(200).end();

  (object.Body as Readable).pipe(res);
}
