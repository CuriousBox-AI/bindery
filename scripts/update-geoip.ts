/**
 * Download or refresh the IP-to-city database used for visitor locations.
 *
 * Default source: DB-IP "IP to City Lite" (https://db-ip.com), licensed
 * CC BY 4.0, published monthly with no account or key required. Set
 * GEOIP_DOWNLOAD_URL to use another MMDB file (a `{month}` placeholder is
 * replaced with YYYY-MM), or GEOIP_DISABLED=true to turn this off.
 *
 * Usage: npx tsx scripts/update-geoip.ts   (skips if the file is < 25 days old)
 */
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

const DB_PATH =
  process.env.GEOIP_DB_PATH || "/data/geoip/dbip-city-lite.mmdb";
const URL_TEMPLATE =
  process.env.GEOIP_DOWNLOAD_URL ||
  "https://download.db-ip.com/free/dbip-city-lite-{month}.mmdb.gz";
const MAX_AGE_MS = 25 * 24 * 60 * 60 * 1000;

function month(offset: number) {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - offset);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function download(url: string, dest: string) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const tmp = `${dest}.download`;
  const body = Readable.fromWeb(res.body as any);
  await pipeline(
    body,
    ...(url.endsWith(".gz") ? [createGunzip()] : []),
    fs.createWriteStream(tmp),
  );
  await fs.promises.rename(tmp, dest);
}

async function main() {
  if (process.env.GEOIP_DISABLED === "true") return;

  try {
    const stat = await fs.promises.stat(DB_PATH);
    if (Date.now() - stat.mtimeMs < MAX_AGE_MS) return;
  } catch {
    // not downloaded yet
  }

  await fs.promises.mkdir(path.dirname(DB_PATH), { recursive: true });

  // The current month's file appears a few days into the month.
  for (const offset of [0, 1]) {
    const url = URL_TEMPLATE.replace("{month}", month(offset));
    try {
      await download(url, DB_PATH);
      console.log(`GeoIP database updated from ${url}`);
      return;
    } catch (error) {
      console.warn(`GeoIP download failed (${url}): ${String(error)}`);
    }
  }
}

main().catch((error) => {
  console.warn(`GeoIP update skipped: ${String(error)}`);
});
