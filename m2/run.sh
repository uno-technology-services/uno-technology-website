#!/bin/bash
# usage: m2/run.sh script.js  (fresh db, backend+static+test, all localhost)
cd "$(dirname "$0")/.."
rm -f /tmp/m2.db*; UNO_DB=/tmp/m2.db node local/server.js >/tmp/be.log 2>&1 & B=$!
node m2/serve.js >/tmp/st.log 2>&1 & S=$!
sleep 1.2
timeout 100 node "$@"; rc=$?
kill $B $S 2>/dev/null; pkill -f m2chrome 2>/dev/null; exit $rc
