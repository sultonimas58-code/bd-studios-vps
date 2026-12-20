#!/usr/bin/env bash
set -euo pipefail

# The VPS build is static and does not run a Node server in production.
# VPS_BUILD skips Next's in-build TypeScript checker to reduce peak memory;
# run `npm run lint` and `npx tsc --noEmit` on a development machine or CI.
export VPS_BUILD=1
export NEXT_TELEMETRY_DISABLED=1
export NEXT_PUBLIC_DATADOG_ENV=off
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=768}"

npm run build

test -f out/index.html || {
  echo "Build selesai tanpa out/index.html" >&2
  exit 1
}

echo "VPS build berhasil. Sajikan folder: $(pwd)/out"
