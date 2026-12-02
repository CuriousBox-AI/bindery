import fs from "node:fs";
import net from "node:net";

import maxmind, { CityResponse, Reader } from "maxmind";

/**
 * Visitor location from a local IP-to-city database (MaxMind MMDB format).
 *
 * By default this is DB-IP's free "IP to City Lite" database
 * (https://db-ip.com, CC BY 4.0), downloaded by scripts/update-geoip.ts.
 * Lookups never leave the server. Without a database file, lookups return
 * null and location is simply left empty.
 */

export const GEOIP_DB_PATH =
  process.env.GEOIP_DB_PATH || "/data/geoip/dbip-city-lite.mmdb";

const RELOAD_INTERVAL_MS = 6 * 60 * 60 * 1000; // pick up monthly updates
const RETRY_MISSING_MS = 10 * 60 * 1000;

let reader: Reader<CityResponse> | null = null;
let readerMtime = 0;
let nextCheckAt = 0;
let loading: Promise<void> | null = null;

async function refreshReader() {
  try {
    const stat = await fs.promises.stat(GEOIP_DB_PATH);
    if (!reader || stat.mtimeMs !== readerMtime) {
      reader = await maxmind.open<CityResponse>(GEOIP_DB_PATH);
      readerMtime = stat.mtimeMs;
    }
    nextCheckAt = Date.now() + RELOAD_INTERVAL_MS;
  } catch {
    // Missing or unreadable file: keep any reader we already have.
    nextCheckAt = Date.now() + RETRY_MISSING_MS;
  }
}

async function getReader(): Promise<Reader<CityResponse> | null> {
  if (process.env.GEOIP_DISABLED === "true") return null;
  if (Date.now() >= nextCheckAt) {
    loading ??= refreshReader().finally(() => {
      loading = null;
    });
    await loading;
  }
  return reader;
}

function isPublicIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const [a, b] = ip.split(".").map(Number);
    return !(
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    return !(
      lower === "::1" ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe80")
    );
  }
  return false;
}

export type IpLocation = {
  continent?: string;
  country?: string;
  region?: string;
  city?: string;
  latitude?: string;
  longitude?: string;
};

export async function lookupIpLocation(
  ip: string | null | undefined,
): Promise<IpLocation | null> {
  if (!ip) return null;
  const address = ip.trim().replace(/^::ffff:/, "");
  if (!isPublicIp(address)) return null;

  const db = await getReader();
  if (!db) return null;

  try {
    const result = db.get(address);
    if (!result) return null;
    const subdivision = result.subdivisions?.[0];
    return {
      continent: result.continent?.code,
      country: result.country?.iso_code,
      region: subdivision?.iso_code || subdivision?.names?.en,
      city: result.city?.names?.en,
      latitude:
        result.location?.latitude != null
          ? String(result.location.latitude)
          : undefined,
      longitude:
        result.location?.longitude != null
          ? String(result.location.longitude)
          : undefined,
    };
  } catch {
    return null;
  }
}
