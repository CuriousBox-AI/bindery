import { NextApiRequest } from "next";

import prisma from "@/lib/prisma";
import { ratelimit } from "@/lib/redis";
import { getIpAddress } from "@/lib/utils/ip";

// Analytics events are only accepted for views created in the last 23 hours.
const MAX_VIEW_AGE_MS = 23 * 60 * 60 * 1000;

type TrackingValidationResult =
  | { ok: true; view: { dataroomId: string | null } }
  | { ok: false; status: number; message: string };

/**
 * Guards the unauthenticated analytics endpoints (record_view, record_click,
 * record_video_view): rate limit per IP and require that the event refers to
 * an existing, recent view whose link and document match the request.
 */
export async function validateTrackingRequest(
  req: NextApiRequest,
  {
    viewId,
    linkId,
    documentId,
  }: { viewId: unknown; linkId: unknown; documentId: unknown },
): Promise<TrackingValidationResult> {
  const ipAddress = getIpAddress(req.headers) ?? "unknown";
  const { success } = await ratelimit(600, "1 m").limit(
    `tracking:${ipAddress}`,
  );
  if (!success) {
    return { ok: false, status: 429, message: "Too many requests" };
  }

  if (
    typeof viewId !== "string" ||
    typeof linkId !== "string" ||
    typeof documentId !== "string" ||
    !viewId ||
    !linkId ||
    !documentId
  ) {
    return { ok: false, status: 400, message: "Invalid body" };
  }

  const view = await prisma.view.findUnique({
    where: { id: viewId },
    select: {
      linkId: true,
      documentId: true,
      dataroomId: true,
      viewedAt: true,
    },
  });

  if (
    !view ||
    view.linkId !== linkId ||
    view.documentId !== documentId ||
    view.viewedAt.getTime() < Date.now() - MAX_VIEW_AGE_MS
  ) {
    return { ok: false, status: 404, message: "View not found" };
  }

  return { ok: true, view: { dataroomId: view.dataroomId } };
}
