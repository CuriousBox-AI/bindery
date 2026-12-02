# Bindery

Self-hosted document and video sharing with link analytics.

Upload a PDF or a video, create a share link, control who can open it, and
see who viewed what, page by page or second by second. Group files into data
rooms with per-link file permissions. Everything runs on your own server with
Docker Compose; the only outside service is SendGrid for email.

Bindery is a fork of [Papermark](https://github.com/mfts/papermark). It keeps
only Papermark's AGPLv3 code: everything upstream ships under its commercial
`ee` license has been removed, and the pieces Bindery needs were rewritten from
scratch. See [LICENSE](LICENSE).

## Features

- **Documents and videos.** PDF (rendered to pages for fast viewing) and video
  (optimized with ffmpeg); images and other file types that need no
  conversion.
- **Share links.** Password protection, email verification with one-time
  codes, allow/deny lists, expiry, download control, watermarks, screenshot
  protection, click-through NDA agreements, custom visitor fields.
- **Analytics.** Views per link and visitor, time spent per page,
  completion rate, video watch time, devices, CSV export.
- **Data rooms.** Folders, viewer groups, and per-link file access (which
  folders and documents a link may view or download), bulk download as zip.
- **Teams.** Invite teammates, notifications for views and uploads by email
  or in Slack channels, outgoing webhooks.

## Architecture

| Service     | Role                                                  |
| ----------- | ----------------------------------------------------- |
| `app`       | Next.js web app and API                               |
| `worker`    | Background jobs (PDF conversion, video, zips, emails) |
| `postgres`  | All application data and analytics                    |
| `redis`     | Job queue, sessions, rate limiting                    |
| `seaweedfs` | S3-compatible file storage                            |
| `caddy`     | HTTPS reverse proxy with automatic certificates       |

Files are served to viewers through short-lived presigned URLs on
`STORAGE_DOMAIN`; the app itself is served on `APP_DOMAIN`.

## Deploy

Requirements: a Linux server with Docker and Docker Compose, two DNS records
pointing at it (for example `docs.example.com` and `files.docs.example.com`),
ports 80 and 443 open, and a SendGrid account with a verified sender.

```sh
git clone https://github.com/your-account/bindery.git
cd bindery
./scripts/setup.sh          # creates .env with random secrets
$EDITOR .env                # set APP_DOMAIN, STORAGE_DOMAIN, SENDGRID_API_KEY, EMAIL_FROM
docker compose up -d --build
```

Open `https://APP_DOMAIN`, sign in with your email, and create your team.
**Sign up right after deploying:** the first account created owns the
instance, and after that sign-up is invite-only (invite people from
Settings → People). To let more addresses sign up without an invite, set
`ALLOWED_SIGNUP_EMAILS` (for example `you@example.com,@yourcompany.com`), or
set `OPEN_SIGNUP=true` to allow anyone.

Database migrations run automatically when the app starts. Data lives in
Docker volumes (`postgres-data`, `seaweedfs-data`, `redis-data`); back up at
least the first two.

### Using your own nginx instead of Caddy

If the server already runs nginx (or you prefer certbot), add this to `.env`:

```sh
COMPOSE_FILE=docker-compose.yml:docker-compose.nginx.yml
```

Caddy is then not started; the app listens on `127.0.0.1:3000` and storage on
`127.0.0.1:8333`. Copy `docker/nginx/bindery.conf` to
`/etc/nginx/sites-available/`, replace the two domain names, enable it and run
`sudo certbot --nginx -d APP_DOMAIN -d STORAGE_DOMAIN`.

### Updating

```sh
git pull
docker compose up -d --build
```

## Development

```sh
./scripts/setup.sh        # .env with secrets (used by docker compose)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres redis seaweedfs
npm install
# append the localhost settings below to .env, then:
npx prisma migrate dev
npx tsx --env-file=.env scripts/ensure-bucket.ts
npm run dev               # web app on http://localhost:3000
npm run worker            # background worker, in a second terminal
```

Local settings to append to `.env` (fill the placeholders from the generated
values in the same file). In Docker these keys are overridden by
`docker-compose.yml`, so they don't affect a deployment:

```sh
NEXT_PUBLIC_BASE_URL=http://localhost:3000
NEXTAUTH_URL=http://localhost:3000
POSTGRES_PRISMA_URL=postgresql://bindery:<POSTGRES_PASSWORD>@localhost:5432/bindery
POSTGRES_PRISMA_URL_NON_POOLING=postgresql://bindery:<POSTGRES_PASSWORD>@localhost:5432/bindery
REDIS_URL=redis://localhost:6379
NEXT_PRIVATE_UPLOAD_ENDPOINT=http://localhost:8333
NEXT_PRIVATE_UPLOAD_PUBLIC_ENDPOINT=http://localhost:8333
NEXT_PRIVATE_UPLOAD_BUCKET=bindery
NEXT_PRIVATE_UPLOAD_ACCESS_KEY_ID=<S3_ACCESS_KEY>
NEXT_PRIVATE_UPLOAD_SECRET_ACCESS_KEY=<S3_SECRET_KEY>
```

Without SendGrid configured, emails (including login codes) are printed to
the app log.

## Visitor location

Visitor city and country come from a local copy of DB-IP's free
[IP to City Lite](https://db-ip.com/db/download/ip-to-city-lite) database,
which the app downloads on first start and refreshes monthly. Lookups happen
on your server; visitor IPs are never sent anywhere. Location is approximate:
country is usually right, city is often the nearest large city or the
network's location. Set `GEOIP_DISABLED=true` to turn it off.

IP geolocation by [DB-IP](https://db-ip.com), licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Slack notifications

Admins can post view notifications to Slack channels under
**Settings → Slack**. Bindery uses Slack
[incoming webhooks](https://api.slack.com/messaging/webhooks), so there is no
Slack app to register with Bindery and nothing in Slack has to reach your
server:

1. At [api.slack.com/apps](https://api.slack.com/apps?new_app=1), choose
   **Create New App → From scratch** and pick your workspace.
2. Open **Incoming Webhooks**, turn it on, then **Add New Webhook to
   Workspace** and choose a channel.
3. Paste the `https://hooks.slack.com/services/…` URL into Bindery and pick
   which events to post. Bindery sends a test message right away.

Add one webhook per channel. Messages are sent by the worker with retries; a
webhook that Slack rejects (deleted channel, uninstalled app) shows the error
in settings. Email notifications are unaffected: each member turns those on
or off under **Settings → Notifications**, so a team can use Slack instead of
email, or both.

## License

[AGPLv3](LICENSE). If you run a modified version for others, you must offer
them its source code; set `SOURCE_CODE_URL` so the app links to it.
