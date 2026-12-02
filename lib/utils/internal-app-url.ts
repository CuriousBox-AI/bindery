/**
 * Base URL for server-to-server calls into this app (cache revalidation,
 * watermarking). In Docker this is the service address
 * (INTERNAL_APP_URL=http://app:3000) so calls don't leave the host through
 * the public domain.
 */
export function internalAppUrl(): string {
  return (
    process.env.INTERNAL_APP_URL ||
    process.env.NEXTAUTH_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}
