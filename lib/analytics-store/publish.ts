import prisma from "@/lib/prisma";

/**
 * Event ingestion. Each function is a single INSERT so it is safe to call on
 * the viewing hot path. Input shapes match the payloads the tracking
 * endpoints already build.
 */

type DeviceFields = {
  country?: string;
  city?: string;
  region?: string;
  latitude?: string;
  longitude?: string;
  ua?: string;
  browser?: string;
  browser_version?: string;
  engine?: string;
  engine_version?: string;
  os?: string;
  os_version?: string;
  device?: string;
  device_vendor?: string;
  device_model?: string;
  cpu_architecture?: string;
  bot?: boolean;
  referer?: string;
  referer_url?: string;
};

function deviceColumns(e: DeviceFields) {
  return {
    country: e.country || "Unknown",
    city: e.city || "Unknown",
    region: e.region || "Unknown",
    latitude: e.latitude || "Unknown",
    longitude: e.longitude || "Unknown",
    ua: e.ua || "Unknown",
    browser: e.browser || "Unknown",
    browserVersion: e.browser_version || "Unknown",
    engine: e.engine || "Unknown",
    engineVersion: e.engine_version || "Unknown",
    os: e.os || "Unknown",
    osVersion: e.os_version || "Unknown",
    device: e.device || "Desktop",
    deviceVendor: e.device_vendor || "Unknown",
    deviceModel: e.device_model || "Unknown",
    cpuArchitecture: e.cpu_architecture || "Unknown",
    bot: e.bot ?? false,
    referer: e.referer || "(direct)",
    refererUrl: e.referer_url || "(direct)",
  };
}

function toDate(value: string | number | Date | undefined): Date {
  if (value === undefined) return new Date();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

export type PageViewInput = DeviceFields & {
  id: string;
  linkId: string;
  documentId: string;
  viewId: string;
  dataroomId?: string | null;
  versionNumber?: number;
  /** unix time in milliseconds */
  time: number;
  /** milliseconds */
  duration: number;
  pageNumber: string;
};

export async function publishPageView(event: PageViewInput) {
  await prisma.pageViewEvent.create({
    data: {
      id: event.id,
      time: toDate(event.time),
      linkId: event.linkId,
      documentId: event.documentId,
      viewId: event.viewId,
      dataroomId: event.dataroomId ?? null,
      versionNumber: event.versionNumber ?? 1,
      duration: Math.max(0, Math.round(event.duration)),
      pageNumber: event.pageNumber,
      ...deviceColumns(event),
    },
  });
}

export type VideoViewInput = DeviceFields & {
  timestamp: string;
  id: string;
  link_id: string;
  document_id: string;
  view_id: string;
  dataroom_id: string | null;
  version_number: number;
  event_type: string;
  start_time: number;
  end_time?: number;
  playback_rate: number;
  volume: number;
  is_muted: number;
  is_focused: number;
  is_fullscreen: number;
  ip_address: string | null;
};

export async function recordVideoView(event: VideoViewInput) {
  await prisma.videoViewEvent.create({
    data: {
      id: event.id,
      timestamp: toDate(event.timestamp),
      linkId: event.link_id,
      documentId: event.document_id,
      viewId: event.view_id,
      dataroomId: event.dataroom_id,
      versionNumber: event.version_number || 1,
      eventType: event.event_type,
      startTime: event.start_time,
      endTime: event.end_time ?? null,
      playbackRate: event.playback_rate,
      volume: event.volume,
      isMuted: event.is_muted,
      isFocused: event.is_focused,
      isFullscreen: event.is_fullscreen,
      ipAddress: event.ip_address,
      ...deviceColumns(event),
    },
  });
}

export type ClickEventInput = {
  timestamp: string;
  event_id: string;
  session_id: string;
  link_id: string;
  document_id: string;
  view_id: string;
  page_number: string;
  href: string;
  version_number: number;
  dataroom_id: string | null;
};

export async function recordClickEvent(event: ClickEventInput) {
  await prisma.clickEvent.create({
    data: {
      id: event.event_id,
      timestamp: toDate(event.timestamp),
      sessionId: event.session_id,
      linkId: event.link_id,
      documentId: event.document_id,
      viewId: event.view_id,
      pageNumber: event.page_number,
      href: event.href,
      versionNumber: event.version_number || 1,
      dataroomId: event.dataroom_id,
    },
  });
}

export type LinkViewInput = Omit<DeviceFields, "region"> & {
  timestamp: string;
  click_id: string;
  view_id: string;
  link_id: string;
  document_id: string | null;
  dataroom_id: string | null;
  continent?: string | null;
  region?: string;
  ip_address: string | null;
};

/** Records a visitor opening a link (location and device for the view). */
export async function recordLinkView(event: LinkViewInput) {
  const { referer, referer_url, ...rest } = event;
  const device = deviceColumns({ ...rest, referer, referer_url });
  await prisma.linkViewEvent.create({
    data: {
      id: event.click_id,
      timestamp: toDate(event.timestamp),
      viewId: event.view_id,
      linkId: event.link_id,
      documentId: event.document_id,
      dataroomId: event.dataroom_id,
      continent: event.continent || "Unknown",
      country: device.country,
      city: device.city,
      region: device.region,
      latitude: device.latitude,
      longitude: device.longitude,
      device: device.device,
      deviceModel: device.deviceModel,
      deviceVendor: device.deviceVendor,
      browser: device.browser,
      browserVersion: device.browserVersion,
      os: device.os,
      osVersion: device.osVersion,
      engine: device.engine,
      engineVersion: device.engineVersion,
      cpuArchitecture: device.cpuArchitecture,
      ua: device.ua,
      bot: device.bot,
      referer: device.referer,
      refererUrl: device.refererUrl,
      ipAddress: event.ip_address,
    },
  });
}

/** @deprecated use recordLinkView */
export const recordLinkViewTB = recordLinkView;

export type WebhookEventInput = {
  event_id: string;
  webhook_id: string;
  message_id: string;
  event: string;
  url: string;
  http_status: number;
  request_body: string;
  response_body: string;
};

export async function recordWebhookEvent(event: WebhookEventInput) {
  await prisma.webhookDeliveryEvent.create({
    data: {
      eventId: event.event_id,
      webhookId: event.webhook_id,
      messageId: event.message_id,
      event: event.event,
      url: event.url,
      httpStatus: event.http_status,
      requestBody: event.request_body,
      responseBody: event.response_body,
    },
  });
}
