#!/usr/bin/env bash
# Copies the other mõd web apps into this site from their own repositories, checked out
# next to this one:
#   score/       mõdScore         (Mobile-Notation)
#   playground/  Music Playground (General-Music)
#   modsinth/engine/  mõdSïnth's synth engine, patch banks and knob panel (modriff, its modsynth/
#                     folder, and the panel's CSS out of its index.html). The page itself
#                     (modsinth/index.html, studio.js, mega.js) is hand-written here.
#   modfxy/engine/    mõdFXY's effects: mõdRïff's effects pad, cut out of its index.html
#                     (build/modfxy/make-engine.py). The page around it is hand-written here.
# play/ (mõdRïff) is made by `npm run publish:web` in the modriff repo, not here.
#
# All three share this origin on purpose: that is what lets them hand songs to each other
# in the browser later (same localStorage / IndexedDB / BroadcastChannel). Their storage
# keys don't collide: mõdRïff uses modo-*, mõdScore mn_* and the "modscore" database,
# Music Playground mp_*.
#
# Only runtime files are copied, and the copies are adjusted for this site:
#   - Music Playground's PostHog snippet is removed, and it gets no visit counter: it is made for
#     children's classes and the site promised it no analytics (privacy.html). The General-Music
#     repo keeps its snippet.
#   - mõdScore gets the site's cookieless visit counter (assets/site.js) and a canonical link.
#   - Music Playground's links to its own bundled copies of mõdScore and mõdRïff point at
#     the real ones next door instead.
#   - Every app's copy of the handoff code (js/suite.js, viz/suite.js) is this site's
#     suite/mod-suite.js, the canonical one, so the copies can't drift apart.
#   lab/score/   a test copy of mõdScore: whatever the Mobile-Notation checkout has checked
#                out (a feature branch, say), to try on a phone before it replaces score/.
#                Only with `lab-score`, never with `all`. See lab/index.html.
# viz/ (mõdRatio) is no longer copied: it is written in this repo (it was synced from the pulse-lab
# repo until December 2026). Only its copy of the handoff code is still refreshed here.
#   modchords/mod-core.js  mõdChörds' chord theory (modSuite, packages/mod-core). The page is hand-written here.
# Run: build/sync-apps.sh [score|playground|modsinth|modfxy|modchords|lab-score], then commit. Never edit score/ or
# playground/: change their repos and sync again.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
src_root="${APPS_SRC:-$(dirname "$here")}"

sync_app() {
  local dir="$1" repo="$2"; shift 2
  local src="$src_root/$repo" dst="$here/$dir"
  [ -d "$src" ] || { echo "missing $src (clone $repo next to this repo, or set APPS_SRC)" >&2; exit 1; }
  rm -rf "$dst"; mkdir -p "$dst"
  (cd "$src" && cp -R --parents "$@" "$dst/")
  local rev; rev="$(git -C "$src" rev-parse --short HEAD 2>/dev/null || echo unknown)"
  printf '%s %s\n' "$repo" "$rev" > "$dst/.source"
  echo "$dir/ <- $repo@$rev ($(find "$dst" -type f | wc -l | tr -d ' ') files)"
}

# The canonical handoff code replaces an app's copy of it. Say so when they differed: then
# the app's repo has an old (or newer!) copy, and should take suite/mod-suite.js.
install_suite() {
  local f="$here/$1"
  if [ -f "$f" ] && ! cmp -s "$f" "$here/suite/mod-suite.js"; then
    echo "$1: the app's copy differed from suite/mod-suite.js; replaced (update its repo too)"
  fi
  cp "$here/suite/mod-suite.js" "$f"
}

want="${1:-all}"
if [ "$want" = all ] || [ "$want" = score ]; then
  sync_app score Mobile-Notation \
    index.html sw.js manifest.webmanifest icon-180.png icon-192.png icon-512.png icon-maskable-512.png \
    js/core.js js/panels.js js/editing.js js/render.js js/marks.js js/audio.js js/io.js js/suite.js js/native.js js/engine.js js/boot.js \
    lib/vexflow.js lib/Tone.js samples
  install_suite score/js/suite.js
  # The site's visit counter (assets/site.js: Cloudflare, cookieless, only on modriff.com) and the
  # address search engines should file the page under. Mobile-Notation keeps neither.
  python3 - "$here/score/index.html" <<'PYS'
import sys, pathlib
p = pathlib.Path(sys.argv[1]); s = p.read_text(encoding='utf-8')
if s.count('</head>') != 1: sys.exit('score/index.html: expected one </head>')
s = s.replace('</head>', '<link rel="canonical" href="https://modriff.com/score/">\n<script defer src="/assets/site.js"></script>\n</head>')
p.write_text(s, encoding='utf-8')
PYS
fi
if [ "$want" = lab-score ]; then
  src="$src_root/Mobile-Notation"
  sync_app lab/score Mobile-Notation \
    index.html sw.js manifest.webmanifest icon-180.png icon-192.png icon-512.png icon-maskable-512.png \
    js/core.js js/panels.js js/editing.js js/render.js js/marks.js js/audio.js js/io.js js/suite.js js/native.js js/engine.js js/boot.js \
    lib/vexflow.js lib/Tone.js samples
  branch="$(git -C "$src" rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"
  printf 'Mobile-Notation %s %s\n' "$(git -C "$src" rev-parse --short HEAD 2>/dev/null || echo unknown)" "$branch" > "$here/lab/score/.source"
  install_suite lab/score/js/suite.js
  python3 - "$here/lab/score" <<'PY2'
import sys, re, pathlib
d = pathlib.Path(sys.argv[1])
def patch(name, pairs):
    p = d / name; s = p.read_text(encoding='utf-8')
    for pat, rep, what in pairs:
        s, n = re.subn(pat, rep, s, count=1)
        if n != 1: sys.exit(f'lab/score/{name}: {what} not found: check Mobile-Notation/{name}')
    p.write_text(s, encoding='utf-8')
# Its own name, kept out of search, and told apart on the home screen.
patch('index.html', [
  (r'<title>mõdStäff</title>', '<title>mõdStäff lab</title>', 'title'),
  (r'(<meta charset="UTF-8">)', r'\1\n<meta name="robots" content="noindex">', 'charset meta'),
  (r'(<meta name="apple-mobile-web-app-title" content=")mõdStäff(">)', r'\1mõdStäff lab\2', 'home-screen title'),
])
patch('manifest.webmanifest', [
  (r'"name": "mõdStäff"', '"name": "mõdStäff lab"', 'name'),
  (r'"short_name": "mõdStäff"', '"short_name": "mõdStäff lab"', 'short_name'),
])
# Caches belong to the whole origin, and each mõdScore worker deletes every other
# "modscore-*" shell cache it finds. Left alone, the lab copy and the real one would
# keep wiping each other's offline copy. The lab gets its own prefix. The sample cache
# (modscore-samples-*) can stay shared: entries are keyed by URL, and neither worker
# sweeps it while both use the same version.
patch('sw.js', [
  (r"const SHELL = 'modscore-shell-", "const SHELL = 'modscorelab-shell-", 'SHELL cache name'),
  (r"k\.startsWith\('modscore-'\)", "k.startsWith('modscorelab-')", 'old-cache sweep'),
])
PY2
fi
if [ "$want" = all ] || [ "$want" = playground ]; then
  sync_app playground General-Music \
    index.html manifest.json sw.js css js icons audio dist THIRD-PARTY-NOTICES.md
  python3 - "$here/playground" <<'PY'
import sys, re, pathlib
d = pathlib.Path(sys.argv[1])
idx = d / 'index.html'
s = idx.read_text(encoding='utf-8')
s2 = re.sub(r'\s*<!-- Usage analytics \(PostHog\).*?</script>', '', s, count=1, flags=re.S)
if s2 == s or 'posthog' in s2.lower():
    sys.exit('PostHog block not removed: check General-Music/index.html')
idx.write_text(s2, encoding='utf-8')
ext = d / 'js' / 'externalapps.js'
e = ext.read_text(encoding='utf-8')
e2 = e.replace('external: "apps/modscore/index.html"', 'external: "../score/"') \
      .replace('external: "apps/modriff/index.html"', 'external: "../play/"')
if '"../score/"' not in e2 or '"../play/"' not in e2:
    sys.exit('companion links not rewritten: check General-Music/js/externalapps.js')
ext.write_text(e2, encoding='utf-8')
PY
  # The single-file offline copy carries the same snippet; strip it there too.
  python3 - "$here/playground/dist/music-playground.html" <<'PY'
import sys, re, pathlib
p = pathlib.Path(sys.argv[1]); s = p.read_text(encoding='utf-8')
s2 = re.sub(r'\s*<!-- Usage analytics \(PostHog\).*?</script>', '', s, count=1, flags=re.S)
if 'posthog.init' in s2: sys.exit('PostHog still in dist/music-playground.html')
p.write_text(s2, encoding='utf-8')
PY
  install_suite playground/js/suite.js
fi
if [ "$want" = all ] || [ "$want" = modchords ]; then
  # mõdChörds' chord theory is mod-core, the file mõdRïff's chords and the Live devices share.
  src="$src_root/modSuite/packages/mod-core/mod-core.js"
  [ -f "$src" ] || { echo "missing $src (clone modSuite next to this repo, or set APPS_SRC)" >&2; exit 1; }
  cp "$src" "$here/modchords/mod-core.js"
  echo "modchords/mod-core.js <- modSuite@$(git -C "$src_root/modSuite" rev-parse --short HEAD 2>/dev/null || echo unknown)"
fi
if [ "$want" = all ] || [ "$want" = modsinth ]; then
  # The web mõdSïnth plays the app's own engine: the JavaScript worklet mõdRïff runs in the
  # browser (the iPhone app runs a C++ port of the same file), every factory bank, the patch
  # roller and the app's knob panel (ui.js), and patches-macro.js, whose models exist only in the
  # native engine: index.html loads it only inside the mõdSïnth app. Left behind: the wavetable pictures.
  src="$src_root/modriff/modsynth"
  [ -d "$src" ] || { echo "missing $src (clone modriff next to this repo, or set APPS_SRC)" >&2; exit 1; }
  dst="$here/modsinth/engine"
  rm -rf "$dst"; mkdir -p "$dst"
  cp "$src/params.js" "$src/fx.js" "$src/engine.js" "$src/dsp.js" "$src/random.js" "$src/ui.js" \
     "$src/patches.js" "$src/patches-extra.js" "$src/patches-modern.js" "$src/patches-levels.js" "$src/patches-macro.js" "$dst/"
  # The knob panel's look is a block of mõdRïff's own stylesheet (everything under .msxu).
  python3 - "$src_root/modriff/index.html" "$dst/ui.css" <<'PYCSS'
import sys, pathlib
s = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8')
a = s.find('/* ── The mõdSïnth front panel')
b = s.find('/* ── Library sheet', a)
if a < 0 or b < 0: sys.exit('mõdSïnth panel CSS not found in modriff/index.html: look for its heading comment')
pathlib.Path(sys.argv[2]).write_text('/* Copied from modriff/index.html by build/sync-apps.sh modsinth. Do not edit. */\n' + s[a:b], encoding='utf-8')
PYCSS
  # The Solo strip's scales, note names and key colours, out of mõdRïff's own tables.
  node "$here/build/modsinth/make-scales.cjs" "$src_root/modriff/index.html" "$dst/scales.js"
  printf 'modriff %s\n' "$(git -C "$src_root/modriff" rev-parse --short HEAD 2>/dev/null || echo unknown)" > "$dst/.source"
  echo "modsinth/engine/ <- modriff/modsynth ($(ls "$dst" | wc -l | tr -d ' ') files)"
fi
if [ "$want" = all ] || [ "$want" = modfxy ]; then
  # mõdFXY plays mõdRïff's own effects pad: its code is cut out of the app's page, unchanged.
  [ -f "$src_root/modriff/index.html" ] || { echo "missing $src_root/modriff (clone modriff next to this repo, or set APPS_SRC)" >&2; exit 1; }
  mkdir -p "$here/modfxy/engine"
  rev="$(git -C "$src_root/modriff" rev-parse --short HEAD 2>/dev/null || echo unknown)"
  python3 "$here/build/modfxy/make-engine.py" "$src_root/modriff/index.html" "$here/modfxy/engine/fx.js" "$rev"
  echo "modfxy/engine/fx.js <- modriff/index.html@$rev"
fi
# mõdRatio is hand-written in viz/, but its handoff code stays the canonical copy.
install_suite viz/suite.js

# Every script a copied page loads, and every file its service worker precaches, must be in
# the copy: mõdScore's js/suite.js was once missed this way, which would have left handoffs
# from the other apps silently doing nothing on modriff.com.
python3 - "$here" <<'PY'
import sys, re, pathlib
root = pathlib.Path(sys.argv[1]); bad = []
for d in ('score', 'playground', 'viz', 'lab/score'):
    app = root / d
    if not app.exists(): continue
    html = (app / 'index.html').read_text(encoding='utf-8')
    refs = re.findall(r'<script[^>]+src="([^"#?]+)"', html)
    refs += re.findall(r'<link[^>]+href="(\./[^"#?]+)"', html)
    if (app / 'sw.js').exists():
        sw = (app / 'sw.js').read_text(encoding='utf-8')
        refs += [r for r in re.findall(r"""['"](\./[^'"]+\.[a-z0-9]+)['"]""", sw)]
    for r in refs:
        if r.startswith(('http:', 'https:', '//')): continue
        if r.startswith('/'):   # from the site's root (/assets/site.js)
            if not (root / r[1:]).exists(): bad.append(f'{d}{r}')
            continue
        if not (app / r.lstrip('./')).exists() and not (app / r.replace('./', '', 1)).exists():
            bad.append(f'{d}/{r}')
if bad: sys.exit('missing from the copy: ' + ', '.join(sorted(set(bad))))
print('every script and precached file is present')
PY
