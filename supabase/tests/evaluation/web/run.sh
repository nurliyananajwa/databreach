#!/usr/bin/env bash
# Starts a temporary copy of the system, runs the tests in a real browser, stops it. LOCAL ONLY.
# Run `npm ci` first. Needs PostgreSQL 16, libfaketime, Playwright, and from nixpkgs: postgrest 16.4, gotrue-supabase 2.188.1.
#   GROUPS_TO_RUN="scenarios table25 dashboard"  (default: all three, each on a fresh copy)
#   PARTS="A B C"                                (only for scenarios)
set -uo pipefail
cd "$(dirname "$0")/../../../.."
D=/tmp/pdpa-web; W=supabase/tests/evaluation/web; mkdir -p $D; rm -f $D/out-*.json; BUILT=
start() {
  rm -f $D/stack.log
  node $W/stack.cjs > $D/stack.log 2>&1 & STACK=$!
  until grep -qE "^ready|Error" $D/stack.log 2>/dev/null; do sleep 1; done
  export $(node -e 'console.log(Object.entries(require("/tmp/pdpa-web/env.json")).map(([k,v])=>k+"="+v).join(" "))')
  [ -n "$BUILT" ] || npx next build > $D/build.log 2>&1; BUILT=yes
  LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1 FAKETIME_TIMESTAMP_FILE=$D/clock FAKETIME_NO_CACHE=1 FAKETIME_DONT_FAKE_MONOTONIC=1 TZ=UTC \
    node node_modules/next/dist/bin/next start -p 3100 > $D/next.log 2>&1 & APP=$!
  sleep 4
}
stop() { kill $APP; kill -TERM $STACK; wait $APP $STACK 2>/dev/null; sleep 2; }
for g in ${GROUPS_TO_RUN:-scenarios table25 dashboard}; do
  start
  case $g in
    scenarios) for part in ${PARTS:-A B C}; do node $W/web.cjs $part; done ;;
    table25) node $W/table25.cjs ;;
    dashboard) node $W/seed-500.cjs && node $W/dashboard.cjs && node $W/dashboard.cjs layout ;;
  esac
  stop
done
echo finished
