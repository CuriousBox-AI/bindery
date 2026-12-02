#!/bin/sh
# Start SeaweedFS (master + volume + filer + S3 gateway) in one process,
# with a single S3 identity taken from the environment.
set -e
: "${S3_ACCESS_KEY:?S3_ACCESS_KEY is required}"
: "${S3_SECRET_KEY:?S3_SECRET_KEY is required}"

cat > /tmp/s3.json <<JSON
{
  "identities": [
    {
      "name": "bindery",
      "credentials": [
        { "accessKey": "${S3_ACCESS_KEY}", "secretKey": "${S3_SECRET_KEY}" }
      ],
      "actions": ["Admin", "Read", "Write", "List", "Tagging"]
    }
  ]
}
JSON

exec weed server -dir=/data -volume.max=0 -s3 -s3.port=8333 -s3.config=/tmp/s3.json
