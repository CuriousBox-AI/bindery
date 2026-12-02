#!/bin/sh
set -e
echo "Applying database migrations…"
npx prisma migrate deploy
echo "Ensuring storage bucket exists…"
npx tsx scripts/ensure-bucket.ts
exec npx next start -p "${PORT:-3000}"
