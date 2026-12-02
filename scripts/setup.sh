#!/bin/sh
# Create .env from .env.example with freshly generated secrets.
set -e
cd "$(dirname "$0")/.."

if [ -f .env ]; then
  echo ".env already exists — not overwriting." >&2
  exit 1
fi

secret() { openssl rand -hex "${1:-32}"; }

cp .env.example .env
for key in POSTGRES_PASSWORD S3_SECRET_KEY NEXTAUTH_SECRET \
  NEXT_PRIVATE_DOCUMENT_PASSWORD_KEY NEXT_PRIVATE_VERIFICATION_SECRET \
  NEXT_PRIVATE_UNSUBSCRIBE_JWT_SECRET INTERNAL_API_KEY REVALIDATE_TOKEN \
  CRON_SECRET; do
  sed -i.bak "s|^${key}=.*|${key}=$(secret)|" .env
done
sed -i.bak "s|^S3_ACCESS_KEY=.*|S3_ACCESS_KEY=$(secret 10)|" .env
rm -f .env.bak

echo "Created .env with generated secrets."
echo "Now edit .env: set APP_DOMAIN, STORAGE_DOMAIN, SENDGRID_API_KEY and EMAIL_FROM."
echo "Then run: docker compose up -d --build"
