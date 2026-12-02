import { sendDataroomDigestNotification } from "@/lib/emails/send-dataroom-digest-notification";
import { sendDataroomNotification } from "@/lib/emails/send-dataroom-notification";
import prisma from "@/lib/prisma";
import { generateUnsubscribeUrl } from "@/lib/utils/unsubscribe";

/**
 * Email a dataroom viewer about newly added documents: a single-document
 * notice, or a digest-style list when several documents were added.
 */
export async function sendDataroomChangeEmail({
  linkUrl,
  dataroomId,
  dataroomDocumentIds,
  viewerId,
  senderUserId,
  teamId,
}: {
  linkUrl: string;
  dataroomId: string;
  dataroomDocumentIds: string[];
  viewerId: string;
  senderUserId: string | null;
  teamId: string;
}): Promise<{ sent: boolean; reason?: string }> {
  if (dataroomDocumentIds.length === 0) {
    return { sent: false, reason: "No document IDs provided" };
  }

  const viewer = await prisma.viewer.findUnique({
    where: { id: viewerId, teamId },
    select: { email: true },
  });
  if (!viewer?.email) return { sent: false, reason: "Viewer not found" };

  const documents = await prisma.dataroomDocument.findMany({
    where: { id: { in: dataroomDocumentIds }, dataroomId },
    select: {
      document: { select: { name: true } },
      dataroom: { select: { name: true } },
    },
  });
  if (documents.length === 0) return { sent: false, reason: "No documents" };

  let senderEmail: string | null = null;
  if (senderUserId) {
    const user = await prisma.user.findUnique({
      where: { id: senderUserId },
      select: { email: true },
    });
    senderEmail = user?.email ?? null;
  }

  const unsubscribeUrl = generateUnsubscribeUrl({
    viewerId,
    dataroomId,
    teamId,
  });
  const dataroomName = documents[0]?.dataroom?.name || "";

  if (documents.length === 1) {
    await sendDataroomNotification({
      dataroomName,
      documentName: documents[0]?.document?.name || "",
      senderEmail,
      to: viewer.email,
      url: linkUrl,
      unsubscribeUrl,
    });
  } else {
    await sendDataroomDigestNotification({
      dataroomName,
      documents: documents.map((doc) => ({
        documentName: doc.document?.name || "Untitled",
      })),
      senderEmail,
      to: viewer.email,
      url: linkUrl,
      preferencesUrl: unsubscribeUrl,
      frequency: "instant",
    });
  }

  return { sent: true };
}
