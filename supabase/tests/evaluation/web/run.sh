#!/usr/bin/env bash
# Starts the temporary copy of the system, clicks through the evaluation, stops it. LOCAL ONLY.
# Run `npm ci` first. Needs PostgreSQL 16, libfaketime, Playwright, and from nixpkgs: postgrest 16.4, gotrue-supabase 2.188.1.
set -uo pipefail
cd "$(dirname "$0")/../../../.."
D=/tmp/pdpa-web; mkdir -p $D; rm -f $D/out-*.json $D/stack.log
node supabase/tests/evaluation/web/stack.cjs > $D/stack.log 2>&1 & STACK=$!
until grep -qE "ready|Error" $D/stack.log 2>/dev/null; do sleep 1; done
export $(node -e 'console.log(Object.entries(require("/tmp/pdpa-web/env.json")).map(([k,v])=>k+"="+v).join(" "))')
npx next build > $D/build.log 2>&1
LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1 FAKETIME_TIMESTAMP_FILE=$D/clock FAKETIME_NO_CACHE=1 FAKETIME_DONT_FAKE_MONOTONIC=1 TZ=UTC \
  node node_modules/next/dist/bin/next start -p 3100 > $D/next.log 2>&1 & APP=$!
sleep 4
for part in ${PARTS:-A B C}; do node supabase/tests/evaluation/web/web.cjs $part; done
kill $APP; kill -TERM $STACK; wait 2>/dev/null; echo finished
