#!/bin/sh
set -e
echo "Applying database migrations…"
npx prisma migrate deploy
echo "Ensuring storage bucket exists…"
npx tsx scripts/ensure-bucket.ts
# Keep the visitor-location database fresh (checks daily, downloads monthly).
(while true; do npx tsx scripts/update-geoip.ts; sleep 86400; done) &
exec npx next start -p "${PORT:-3000}"
