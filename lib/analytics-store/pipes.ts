import { Prisma } from "@prisma/client";

import { VIDEO_EVENT_TYPES } from "@/lib/constants";
import prisma from "@/lib/prisma";
import { WEBHOOK_TRIGGERS } from "@/lib/webhook/constants";

/**
 * Analytics queries over the Postgres event tables.
 *
 * Every query resolves to `{ data, rows }`, where `data` is the list of result
 * rows. Time bounds (`since` / `until`) are unix milliseconds; `until` is
 * optional and unbounded when omitted. ID lists may be given either as arrays
 * or as comma-separated strings.
 */

export type QueryResult<T> = { data: T[]; rows: number };

type IdList = string | string[] | undefined;

function ids(list: IdList): string[] {
  if (!list) return [];
  const arr = Array.isArray(list) ? list : list.split(",");
  return arr.map((id) => id.trim()).filter(Boolean);
}

function result<T>(data: T[]): QueryResult<T> {
  return { data, rows: data.length };
}

function since(ms: number | undefined) {
  return new Date(ms ?? 0);
}

function until(ms: number | undefined) {
  return ms === undefined ? Prisma.empty : Prisma.sql`AND "time" <= ${new Date(ms)}`;
}

function num(value: unknown): number {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

/* ------------------------------------------------------------------ */
/* Page views                                                          */
/* ------------------------------------------------------------------ */

/** Average time per page across views (each view's time on a page summed first). */
export async function getTotalAvgPageDuration(params: {
  documentId: string;
  excludedLinkIds: IdList;
  excludedViewIds: IdList;
  since: number;
  until?: number;
}) {
  const rows = await prisma.$queryRaw<
    { versionNumber: number; pageNumber: string; avg_duration: number }[]
  >`
    SELECT "versionNumber", "pageNumber", AVG(per_view)::float8 AS avg_duration
    FROM (
      SELECT "versionNumber", "pageNumber", "viewId", SUM("duration") AS per_view
      FROM analytics_page_views
      WHERE "documentId" = ${params.documentId}
        AND "time" >= ${since(params.since)} ${until(params.until)}
        AND NOT ("linkId" = ANY(${ids(params.excludedLinkIds)}::text[]))
        AND NOT ("viewId" = ANY(${ids(params.excludedViewIds)}::text[]))
      GROUP BY "versionNumber", "pageNumber", "viewId"
    ) per_view_durations
    GROUP BY "versionNumber", "pageNumber"
    ORDER BY "versionNumber" ASC, "pageNumber" ASC
  `;
  return result(
    rows.map((r) => ({
      versionNumber: num(r.versionNumber),
      pageNumber: r.pageNumber,
      avg_duration: num(r.avg_duration),
    })),
  );
}

/** Time spent per page in a single view. */
export async function getViewPageDuration(params: {
  documentId: string;
  viewId: string;
  since: number;
  until?: number;
}) {
  const rows = await prisma.$queryRaw<
    { pageNumber: string; sum_duration: bigint }[]
  >`
    SELECT "pageNumber", SUM("duration") AS sum_duration
    FROM analytics_page_views
    WHERE "documentId" = ${params.documentId}
      AND "viewId" = ${params.viewId}
      AND "time" >= ${since(params.since)} ${until(params.until)}
    GROUP BY "pageNumber"
    ORDER BY "pageNumber" ASC
  `;
  return result(
    rows.map((r) => ({
      pageNumber: r.pageNumber,
      sum_duration: num(r.sum_duration),
    })),
  );
}

/** Number of distinct pages seen per view. */
export async function getViewCompletionStats(params: {
  documentId: string;
  excludedViewIds: IdList;
  since: number;
}) {
  const rows = await prisma.$queryRaw<
    { viewId: string; versionNumber: number; pages_viewed: bigint }[]
  >`
    SELECT "viewId", "versionNumber", COUNT(DISTINCT "pageNumber") AS pages_viewed
    FROM analytics_page_views
    WHERE "documentId" = ${params.documentId}
      AND NOT ("viewId" = ANY(${ids(params.excludedViewIds)}::text[]))
      AND "time" >= ${since(params.since)}
    GROUP BY "viewId", "versionNumber"
  `;
  return result(
    rows.map((r) => ({
      viewId: r.viewId,
      versionNumber: num(r.versionNumber),
      pages_viewed: num(r.pages_viewed),
    })),
  );
}

/** Total time spent on a document. */
export async function getTotalDocumentDuration(params: {
  documentId: string;
  excludedLinkIds: IdList;
  excludedViewIds: IdList;
  since: number;
  until?: number;
}) {
  const rows = await prisma.$queryRaw<{ sum_duration: bigint | null }[]>`
    SELECT SUM("duration") AS sum_duration
    FROM analytics_page_views
    WHERE "documentId" = ${params.documentId}
      AND "time" >= ${since(params.since)} ${until(params.until)}
      AND NOT ("linkId" = ANY(${ids(params.excludedLinkIds)}::text[]))
      AND NOT ("viewId" = ANY(${ids(params.excludedViewIds)}::text[]))
  `;
  return result(rows.map((r) => ({ sum_duration: num(r.sum_duration) })));
}

/** Total time and number of views for a link on a document. */
export async function getTotalLinkDuration(params: {
  linkId: string;
  documentId: string;
  excludedViewIds: IdList;
  since: number;
  until?: number;
}) {
  const rows = await prisma.$queryRaw<
    { sum_duration: bigint | null; view_count: bigint }[]
  >`
    SELECT SUM("duration") AS sum_duration, COUNT(DISTINCT "viewId") AS view_count
    FROM analytics_page_views
    WHERE "linkId" = ${params.linkId}
      AND "documentId" = ${params.documentId}
      AND "time" >= ${since(params.since)} ${until(params.until)}
      AND NOT ("viewId" = ANY(${ids(params.excludedViewIds)}::text[]))
  `;
  return result(
    rows.map((r) => ({
      sum_duration: num(r.sum_duration),
      view_count: num(r.view_count),
    })),
  );
}

/** Total time across a set of views. */
export async function getTotalViewerDuration(params: {
  viewIds: IdList;
  since: number;
  until?: number;
}) {
  const rows = await prisma.$queryRaw<{ sum_duration: bigint | null }[]>`
    SELECT SUM("duration") AS sum_duration
    FROM analytics_page_views
    WHERE "viewId" = ANY(${ids(params.viewIds)}::text[])
      AND "time" >= ${since(params.since)} ${until(params.until)}
  `;
  return result(rows.map((r) => ({ sum_duration: num(r.sum_duration) })));
}

/** Time spent per view in a dataroom. */
export async function getTotalDataroomDuration(params: {
  dataroomId: string;
  excludedLinkIds: IdList;
  excludedViewIds: IdList;
  since: number;
  until?: number;
}) {
  const rows = await prisma.$queryRaw<
    { viewId: string; sum_duration: bigint }[]
  >`
    SELECT "viewId", SUM("duration") AS sum_duration
    FROM analytics_page_views
    WHERE "dataroomId" = ${params.dataroomId}
      AND "time" >= ${since(params.since)} ${until(params.until)}
      AND NOT ("linkId" = ANY(${ids(params.excludedLinkIds)}::text[]))
      AND NOT ("viewId" = ANY(${ids(params.excludedViewIds)}::text[]))
    GROUP BY "viewId"
  `;
  return result(
    rows.map((r) => ({ viewId: r.viewId, sum_duration: num(r.sum_duration) })),
  );
}

/** Total time a set of views spent on one document. */
export async function getDocumentDurationPerViewer(params: {
  documentId: string;
  viewIds: IdList;
}) {
  const rows = await prisma.$queryRaw<{ sum_duration: bigint | null }[]>`
    SELECT SUM("duration") AS sum_duration
    FROM analytics_page_views
    WHERE "documentId" = ${params.documentId}
      AND "viewId" = ANY(${ids(params.viewIds)}::text[])
  `;
  return result(rows.map((r) => ({ sum_duration: num(r.sum_duration) })));
}

/** Per-document time and pages viewed for a set of dataroom views. */
export async function getDataroomViewDocumentStats(params: {
  viewIds: IdList;
}) {
  const rows = await prisma.$queryRaw<
    {
      viewId: string;
      documentId: string;
      sum_duration: bigint;
      pages_viewed: bigint;
    }[]
  >`
    SELECT "viewId", "documentId",
           SUM("duration") AS sum_duration,
           COUNT(DISTINCT "pageNumber") AS pages_viewed
    FROM analytics_page_views
    WHERE "viewId" = ANY(${ids(params.viewIds)}::text[])
    GROUP BY "viewId", "documentId"
  `;
  return result(
    rows.map((r) => ({
      viewId: r.viewId,
      documentId: r.documentId,
      sum_duration: num(r.sum_duration),
      pages_viewed: num(r.pages_viewed),
    })),
  );
}

/* ------------------------------------------------------------------ */
/* Visitor location / device                                           */
/* ------------------------------------------------------------------ */

type UserAgentRow = {
  country: string;
  city: string;
  browser: string;
  os: string;
  device: string;
};

const userAgentSelect = {
  country: true,
  city: true,
  browser: true,
  os: true,
  device: true,
} as const;

/** Location and device recorded when the view was opened. */
export async function getViewUserAgent(params: {
  viewId: string;
}): Promise<QueryResult<UserAgentRow>> {
  const row = await prisma.linkViewEvent.findFirst({
    where: { viewId: params.viewId },
    select: userAgentSelect,
  });
  return result(row ? [row] : []);
}

/** Fallback: location and device from the view's page events. */
export async function getViewUserAgent_v2(params: {
  documentId: string;
  viewId: string;
  since: number;
}): Promise<QueryResult<UserAgentRow>> {
  const row = await prisma.pageViewEvent.findFirst({
    where: {
      documentId: params.documentId,
      viewId: params.viewId,
      time: { gte: since(params.since) },
    },
    select: userAgentSelect,
  });
  return result(row ? [row] : []);
}

/* ------------------------------------------------------------------ */
/* Video and click events                                              */
/* ------------------------------------------------------------------ */

type VideoEventType = (typeof VIDEO_EVENT_TYPES)[number];

const videoSelect = {
  timestamp: true,
  viewId: true,
  eventType: true,
  startTime: true,
  endTime: true,
  playbackRate: true,
  volume: true,
  isMuted: true,
  isFocused: true,
  isFullscreen: true,
} as const;

function mapVideoEvent(e: {
  timestamp: Date;
  viewId: string;
  eventType: string;
  startTime: number;
  endTime: number | null;
  playbackRate: number;
  volume: number;
  isMuted: number;
  isFocused: number;
  isFullscreen: number;
}) {
  return {
    timestamp: e.timestamp.toISOString(),
    view_id: e.viewId,
    event_type: e.eventType as VideoEventType,
    start_time: e.startTime,
    end_time: e.endTime ?? 0,
    playback_rate: e.playbackRate,
    volume: e.volume,
    is_muted: e.isMuted,
    is_focused: e.isFocused,
    is_fullscreen: e.isFullscreen,
  };
}

export async function getVideoEventsByDocument(params: {
  document_id: string;
}) {
  const events = await prisma.videoViewEvent.findMany({
    where: { documentId: params.document_id },
    orderBy: { timestamp: "asc" },
    select: videoSelect,
  });
  return result(events.map(mapVideoEvent));
}

export async function getVideoEventsByView(params: {
  document_id: string;
  view_id: string;
}) {
  const events = await prisma.videoViewEvent.findMany({
    where: { documentId: params.document_id, viewId: params.view_id },
    orderBy: { timestamp: "asc" },
    select: videoSelect,
  });
  return result(events.map(mapVideoEvent));
}

export async function getClickEventsByView(params: {
  document_id: string;
  view_id: string;
}) {
  const events = await prisma.clickEvent.findMany({
    where: { documentId: params.document_id, viewId: params.view_id },
    orderBy: { timestamp: "asc" },
  });
  return result(
    events.map((e) => ({
      timestamp: e.timestamp.toISOString(),
      document_id: e.documentId,
      dataroom_id: e.dataroomId,
      view_id: e.viewId,
      page_number: e.pageNumber,
      version_number: e.versionNumber,
      href: e.href,
    })),
  );
}

/* ------------------------------------------------------------------ */
/* Webhook delivery log                                                */
/* ------------------------------------------------------------------ */

/** Latest 100 deliveries of a webhook. */
export async function getWebhookEvents(params: { webhookId: string }) {
  const events = await prisma.webhookDeliveryEvent.findMany({
    where: { webhookId: params.webhookId },
    orderBy: { timestamp: "desc" },
    take: 100,
  });
  return result(
    events.map((e) => ({
      event_id: e.eventId,
      webhook_id: e.webhookId,
      message_id: e.messageId,
      event: e.event as (typeof WEBHOOK_TRIGGERS)[number],
      url: e.url,
      http_status: e.httpStatus,
      request_body: e.requestBody,
      response_body: e.responseBody,
      timestamp: e.timestamp.toISOString(),
    })),
  );
}
