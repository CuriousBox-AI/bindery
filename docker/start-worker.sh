#!/bin/sh
set -e
# The worker tsconfig switches JSX to the automatic runtime (email templates).
exec npx tsx --tsconfig worker/tsconfig.json worker/index.ts
