import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import {
  isPrivateOrReservedIpAddress,
  isPublicHostnameLiteral,
  normalizeHostnameForSSRF,
} from "@/lib/utils/ssrf-protection";

/**
 * Synchronous checks for an outbound (e.g. webhook) URL: https only (http is
 * allowed outside production), no embedded credentials, and the hostname must
 * not be a private/loopback/link-local literal.
 */
export function isAllowedOutboundUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  const allowHttp = process.env.NODE_ENV !== "production";
  if (
    parsed.protocol !== "https:" &&
    !(allowHttp && parsed.protocol === "http:")
  ) {
    return false;
  }
  if (parsed.username || parsed.password) return false;

  return isPublicHostnameLiteral(parsed.hostname);
}

/**
 * Full outbound URL check: runs {@link isAllowedOutboundUrl} and then resolves
 * the hostname, refusing it if any resolved address is private, loopback,
 * link-local, CGNAT, metadata or otherwise reserved.
 */
export async function isPublicOutboundUrl(url: string): Promise<boolean> {
  if (!isAllowedOutboundUrl(url)) return false;

  const hostname = normalizeHostnameForSSRF(new URL(url).hostname);
  if (isIP(hostname)) return !isPrivateOrReservedIpAddress(hostname);

  try {
    const addresses = await lookup(hostname, { all: true, verbatim: true });
    return (
      addresses.length > 0 &&
      !addresses.some((entry) => isPrivateOrReservedIpAddress(entry.address))
    );
  } catch {
    return false;
  }
}
