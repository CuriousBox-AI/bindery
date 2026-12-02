import { sendViewedDataroomEmail } from "@/lib/emails/send-viewed-dataroom";
import { sendViewedDocumentEmail } from "@/lib/emails/send-viewed-document";
import { dispatchNotification } from "@/lib/notifications/dispatch";
import type { NotificationRecipient } from "@/lib/notifications/resolve-recipients";
import prisma from "@/lib/prisma";
import { buildViewMessage } from "@/lib/slack/messages";
import { notifySlack } from "@/lib/slack/notify";
import { log } from "@/lib/utils";
import type { TeamNotificationType } from "@/lib/zod/schemas/notifications";

type LocationData = {
  continent: string | null;
  country: string;
  region: string;
  city: string;
};

/**
 * Tell the team that a document or dataroom was viewed: by email (per each
 * member's preferences) and in any Slack channels subscribed to the event.
 * Runs in-process after a view is recorded; failures are logged, never thrown.
 */
export async function sendViewNotification({
  viewId,
  locationData,
}: {
  viewId: string;
  locationData: LocationData;
}): Promise<void> {
  try {
    const view = await prisma.view.findUnique({
      where: { id: viewId },
      select: {
        viewType: true,
        viewerEmail: true,
        linkId: true,
        link: { select: { name: true, ownerId: true } },
        document: {
          select: { teamId: true, id: true, name: true, ownerId: true },
        },
        dataroom: { select: { teamId: true, id: true, name: true } },
        team: {
          select: { ignoredDomains: true },
        },
      },
    });

    if (!view) return;

    const teamId =
      view.viewType === "DOCUMENT_VIEW"
        ? view.document?.teamId
        : view.dataroom?.teamId;
    if (!teamId) return;

    if (view.viewerEmail && view.team?.ignoredDomains) {
      const viewerDomain = view.viewerEmail.split("@").pop();
      const ignoredDomainList = view.team.ignoredDomains.map((d) =>
        d.startsWith("@") ? d.substring(1) : d,
      );
      if (viewerDomain && ignoredDomainList.includes(viewerDomain)) return;
    }

    const notificationType: TeamNotificationType =
      view.viewType === "DOCUMENT_VIEW" ? "DOCUMENT_VIEW" : "DATAROOM_VIEW";

    const linkName = view.link?.name || `Link #${view.linkId.slice(-5)}`;

    // Leave location out of the email when it isn't known.
    const known = (value?: string | null) =>
      value && value !== "Unknown" ? value : undefined;
    const locationString =
      [
        known(locationData.city),
        locationData.country === "US" ? known(locationData.region) : undefined,
        known(locationData.country),
      ]
        .filter(Boolean)
        .join(", ") || undefined;

    const isDocument = view.viewType === "DOCUMENT_VIEW";
    const item = isDocument ? view.document : view.dataroom;
    if (item) {
      await notifySlack({
        teamId,
        event: notificationType as "DOCUMENT_VIEW" | "DATAROOM_VIEW",
        message: buildViewMessage({
          kind: isDocument ? "document" : "dataroom",
          itemId: item.id,
          itemName: item.name,
          viewerEmail: view.viewerEmail,
          linkName,
          locationString,
        }),
      });
    }

    const recipients = await dispatchNotification({
      teamId,
      notificationType,
      linkOwnerId: view.link?.ownerId,
      documentOwnerId: view.document?.ownerId,
    });

    if (recipients.length === 0) return;

    await sendImmediateEmail({
      view,
      primaryRecipient: recipients[0],
      ccRecipients: recipients.slice(1).map((r) => r.email),
      linkName,
      locationString,
    });
  } catch (error) {
    log({
      message: `Failed to send view notification for viewId ${viewId}: ${error}`,
      type: "error",
    });
  }
}

async function sendImmediateEmail({
  view,
  primaryRecipient,
  ccRecipients,
  linkName,
  locationString,
}: {
  view: {
    viewType: string;
    viewerEmail: string | null;
    linkId: string;
    document: { id: string; name: string } | null;
    dataroom: { id: string; name: string } | null;
  };
  primaryRecipient: NotificationRecipient;
  ccRecipients: string[];
  linkName: string;
  locationString?: string;
}) {
  if (view.viewType === "DOCUMENT_VIEW") {
    await sendViewedDocumentEmail({
      ownerEmail: primaryRecipient.email,
      documentId: view.document!.id,
      documentName: view.document!.name,
      linkName,
      viewerEmail: view.viewerEmail,
      teamMembers: ccRecipients,
      locationString,
    });
  } else {
    await sendViewedDataroomEmail({
      ownerEmail: primaryRecipient.email,
      dataroomId: view.dataroom!.id,
      dataroomName: view.dataroom!.name,
      viewerEmail: view.viewerEmail,
      linkName,
      teamMembers: ccRecipients,
      locationString,
    });
  }
}
