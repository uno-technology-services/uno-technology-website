#!/usr/bin/env python3
"""check_refs.py — every local src/href in every HTML file must resolve to a repo file.
Strips ?v= cache-busters; skips external URLs, clean-URL store paths, and JS template fragments."""
import os, re, sys
pat = re.compile(r'(?:src|href)="([A-Za-z0-9_./-]+?)(?:\?[^"]*)?"')
missing = []
skip_prefixes = ('store/', 'wa.me')
for fn in sorted(os.listdir('.')):
    if not fn.endswith('.html'):
        continue
    src = open(fn, encoding='utf-8', errors='replace').read()
    for m in pat.finditer(src):
        u = m.group(1)
        if u.startswith(('http', '//', 'mailto:', 'tel:', 'sms:', 'data:', 'javascript:')):
            continue
        p = u.lstrip('./').lstrip('/')
        if not p or p in ('store',) or p.startswith(skip_prefixes):
            continue
        if not os.path.exists(p):
            missing.append(f'{fn} -> {u}')
if missing:
    print('BROKEN LOCAL REFS:')
    print('\n'.join(missing))
    sys.exit(1)
print('all local refs resolve')
