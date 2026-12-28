#!/usr/bin/env python3
"""Copy mõdSämpler's (or mõdKït's) starter sounds from a modriff checkout.

    python3 build/modsampler/copy-sounds.py ../modriff [modkit]

Reads the `file:` entries in <page>/library.js (modsampler unless named), copies each from <modriff>/samples/ into
<page>/sounds/ byte for byte, and writes <page>/sounds/SOURCES.csv with the rows from
<modriff>/samples/SOURCES.csv. It refuses a file whose row is missing, not VERIFIED, or under
a licence that owes a credit line: the page has no credits screen, so it ships only CC0 sounds
and the project owner's own.
"""
import csv, hashlib, io, pathlib, re, shutil, sys

site = pathlib.Path(__file__).resolve().parents[2]
modriff = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else site.parent / 'modriff').resolve()
page = sys.argv[2] if len(sys.argv) > 2 else 'modsampler'
files = re.findall(r"file: '([^']+)'", (site / page / 'library.js').read_text())
files = [f for f in files if not f.startswith('machines/')]   # mõdKït's code-made drums live beside sounds/, not in it
text = (modriff / 'samples/SOURCES.csv').read_text()
reader = csv.DictReader(io.StringIO(text))
rows = {r['path']: r for r in reader}
allowed = {'CC0 1.0', 'original work of the project owner'}
out = site / page / 'sounds'
if out.exists():
    shutil.rmtree(out)
problems, kept = [], []
for f in files:
    row = rows.get('samples/' + f)
    if not row:
        problems.append(f + ': no row in SOURCES.csv'); continue
    if row['status'] != 'VERIFIED' or row['license'] not in allowed or row['attribution_required'] == 'yes':
        problems.append(f + ': ' + row['license'] + ' / ' + row['status']); continue
    src = modriff / 'samples' / f
    data = src.read_bytes()
    if hashlib.sha256(data).hexdigest() != row['sha256']:
        problems.append(f + ': sha256 differs from SOURCES.csv'); continue
    dst = out / f
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(data)
    kept.append(row)
if problems:
    sys.exit('Not copied:\n  ' + '\n  '.join(problems))
with open(out / 'SOURCES.csv', 'w', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=reader.fieldnames)
    w.writeheader()
    for r in kept:
        w.writerow(r)
size = sum((out / f).stat().st_size for f in files)
print(f'{len(kept)} sounds, {size // 1024} KB, into {out.relative_to(site)}')
