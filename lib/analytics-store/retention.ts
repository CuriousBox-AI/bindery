import prisma from "@/lib/prisma";

/**
 * Deletes analytics events older than `olderThanDays`. Defaults to the
 * ANALYTICS_RETENTION_DAYS env var; when neither is set, nothing is deleted
 * (events are kept forever).
 */
export async function pruneAnalytics(
  olderThanDays: number | undefined = process.env.ANALYTICS_RETENTION_DAYS
    ? Number(process.env.ANALYTICS_RETENTION_DAYS)
    : undefined,
) {
  if (!olderThanDays || !Number.isFinite(olderThanDays) || olderThanDays <= 0) {
    return { skipped: true as const };
  }

  const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);

  const [pageViews, videoViews, clicks, linkViews, webhookEvents] =
    await prisma.$transaction([
      prisma.pageViewEvent.deleteMany({ where: { time: { lt: cutoff } } }),
      prisma.videoViewEvent.deleteMany({ where: { timestamp: { lt: cutoff } } }),
      prisma.clickEvent.deleteMany({ where: { timestamp: { lt: cutoff } } }),
      prisma.linkViewEvent.deleteMany({ where: { timestamp: { lt: cutoff } } }),
      prisma.webhookDeliveryEvent.deleteMany({
        where: { timestamp: { lt: cutoff } },
      }),
    ]);

  return {
    skipped: false as const,
    cutoff,
    deleted: {
      pageViews: pageViews.count,
      videoViews: videoViews.count,
      clicks: clicks.count,
      linkViews: linkViews.count,
      webhookEvents: webhookEvents.count,
    },
  };
}
