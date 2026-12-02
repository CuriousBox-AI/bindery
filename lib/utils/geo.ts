import { Geo } from "../types";
import { lookupIpLocation } from "./geoip";

type HeaderBag = { [key: string]: string | string[] | undefined };

// Geolocation headers set by a CDN or reverse proxy: Cloudflare's `cf-ip*`
// headers, or generic `x-geo-*` headers your proxy can inject from a GeoIP
// database. Without them, geo fields are simply left empty.
const GEO_HEADERS = {
  continent: ["cf-ipcontinent", "x-geo-continent"],
  country: ["cf-ipcountry", "x-geo-country"],
  region: ["cf-region-code", "x-geo-region"],
  city: ["cf-ipcity", "x-geo-city"],
  latitude: ["cf-iplatitude", "x-geo-latitude"],
  longitude: ["cf-iplongitude", "x-geo-longitude"],
} as const;

export type RequestGeo = Geo & { continent?: string };

function decode(value?: string) {
  if (!value) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function resolveGeo(get: (name: string) => string | undefined): RequestGeo {
  const pick = (names: readonly string[]) =>
    names.map(get).find((v): v is string => !!v);
  return {
    continent: pick(GEO_HEADERS.continent),
    country: pick(GEO_HEADERS.country),
    region: pick(GEO_HEADERS.region),
    city: decode(pick(GEO_HEADERS.city)),
    latitude: pick(GEO_HEADERS.latitude),
    longitude: pick(GEO_HEADERS.longitude),
  };
}

/** Geolocation from a Node/Next.js API request's headers object. */
export function getGeoData(headers: HeaderBag): RequestGeo {
  return resolveGeo((name) => {
    const value = headers[name];
    return Array.isArray(value) ? value[0] : value;
  });
}

/** Geolocation from a fetch-style Request. */
export function getRequestGeo(request: Request): RequestGeo {
  return resolveGeo((name) => request.headers.get(name) ?? undefined);
}

/**
 * Location from proxy/CDN headers when present, otherwise from the local
 * IP-to-city database (see lib/utils/geoip.ts).
 */
async function withIpFallback(
  geo: RequestGeo,
  ip: string | null | undefined,
): Promise<RequestGeo> {
  if (geo.country) return geo;
  const fromIp = await lookupIpLocation(ip);
  return fromIp ? { ...geo, ...fromIp } : geo;
}

export function getGeoDataWithLookup(
  headers: HeaderBag,
  ip: string | null | undefined,
): Promise<RequestGeo> {
  return withIpFallback(getGeoData(headers), ip);
}

export function getRequestGeoWithLookup(
  request: Request,
  ip: string | null | undefined,
): Promise<RequestGeo> {
  return withIpFallback(getRequestGeo(request), ip);
}

export const LOCALHOST_IP = "127.0.0.1";
