#!/bin/sh
# prepush_gate.sh BASEDIR [UPSTREAM_MANIFEST] — verify every file's diff base is still current.
# BASEDIR holds pristine copies of the files the batch started from (same relative paths).
# Default truth: repo main (one git-tree API call; blob sha = sha1("blob <len>\0" + bytes)).
# UPSTREAM_MANIFEST (optional): pipe-table "| path | base-md5 | output-md5 |" from a pack
# scheduled EARLIER in the same publish window; files listed there must match the upstream
# pack's OUTPUT md5 instead of repo main, so a later batch never reverts an earlier one.
# Exits 1 and lists every stale or missing base.
set -e
BASE="${1:?usage: prepush_gate.sh BASEDIR [UPSTREAM_MANIFEST]}"
UPSTREAM="${2:-}"
curl -s "https://api.github.com/repos/uno-technology-services/uno-technology-website/git/trees/main?recursive=1" > /tmp/prepush_tree.json
BASE="$BASE" UPSTREAM="$UPSTREAM" python3 - <<'PYEOF'
import json, hashlib, os, re, sys
base, up = os.environ['BASE'], os.environ.get('UPSTREAM') or ''
tree = {t['path']: t['sha'] for t in json.load(open('/tmp/prepush_tree.json'))['tree']}
upstream = {}
if up:
    for line in open(up):
        m = re.search(r'\|\s*([\w./-]+)\s*\|\s*([0-9a-f]{32})\s*\|\s*([0-9a-f]{32})\s*\|', line)
        if m: upstream[m.group(1)] = m.group(3)
def blob_sha(p):
    d = open(p,'rb').read()
    return hashlib.sha1(b'blob %d\0' % len(d) + d).hexdigest()
bad = []
for root, _, files in os.walk(base):
    for fn in files:
        p = os.path.join(root, fn)
        rel = os.path.relpath(p, base)
        if rel in upstream:
            if hashlib.md5(open(p,'rb').read()).hexdigest() != upstream[rel]:
                bad.append(rel + ' (stale vs upstream pack output)')
        elif rel not in tree: bad.append(rel + ' (deleted from repo)')
        elif tree[rel] != blob_sha(p): bad.append(rel + ' (stale base)')
if bad:
    print('GATE FAIL:'); [print(' ', b) for b in bad]; sys.exit(1)
print('GATE PASS: all diff bases current (%d upstream-pinned)' % len(upstream))
PYEOF
