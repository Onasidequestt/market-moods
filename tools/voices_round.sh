#!/bin/sh
# one wall-street-voices round (daily, on the Mac mini; LaunchAgent tools/com.marketmoods.voices.plist):
#   update.py (feeds + local model + site files + Polymarket + S&P close + weekly link watch) -> assemble.py -> build.mjs
#   -> hub build -> node check.js, then publish ONLY if every step passed and the output changed.
# It runs in a throwaway git worktree made from a freshly fetched origin/main, so the working tree of $MM_REPO
# (~/MARKET_MOODS, which serves the LAN copy with MM_LOCAL=1) is never touched. The worktree uses the repo's own
# core.sshCommand (the deploy key ~/.ssh/marketmoods_deploy) to push HEAD:main. If the push is rejected (main moved),
# the worktree is thrown away and the whole round runs once more from a fresh fetch; a second rejection gives up.
# Guards: a lock (two rounds never overlap; a lock older than 3 hours is taken over) and an outer time limit for the
# whole round (VOICES_ROUND_MINUTES, default 90), after which the round is stopped and its worktree removed.
# usage: tools/voices_round.sh [--dry-run] [--overlay DIR]
#   --dry-run       everything except commit and push; prints what it would publish
#   --overlay DIR   copy this tool's files from DIR over the fresh checkout first (testing only: implies --dry-run)
repo="${MM_REPO:-$HOME/MARKET_MOODS}"; dry=""; overlay=""; args="$*"
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) dry=1 ;;
    --overlay) overlay="$2"; [ -n "$overlay" ] || { echo "usage: $0 [--dry-run] [--overlay DIR]"; exit 2; }; shift ;;
    *) echo "usage: $0 [--dry-run] [--overlay DIR]"; exit 2 ;;
  esac; shift
done
[ -n "$overlay" ] && dry=1   # overlaid files are not on main: never publish them
S=research-src/wall-street-voices

# ---- outer layer: lock + time limit, then run this same script as the inner round
if [ -z "$VOICES_INNER" ]; then
  gdir=$(git -C "$repo" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || { echo "error: $repo is not a git repo"; exit 1; }
  lock="$gdir/voices-round.lock"
  if ! mkdir "$lock" 2>/dev/null; then
    age=$(( $(date +%s) - $(stat -f %m "$lock" 2>/dev/null || echo 0) ))
    if [ "$age" -lt 10800 ]; then echo "another voices round is running (lock $lock, ${age}s old); skipping"; exit 0; fi
    echo "taking over a stale lock (${age}s old)"; rm -rf "$lock"; mkdir "$lock" || { echo "error: lock"; exit 1; }
  fi
  echo $$ > "$lock/pid"
  trap 'rm -rf "$lock"' EXIT
  trap 'exit 1' INT TERM
  VOICES_INNER=1 python3 -B - "$0" ${VOICES_ROUND_MINUTES:-90} $args <<'PY'
import os, signal, subprocess, sys
script, minutes, rest = sys.argv[1], float(sys.argv[2]), sys.argv[3:]
p = subprocess.Popen(["/bin/sh", script] + rest, start_new_session=True)
try: sys.exit(p.wait(timeout=minutes * 60))
except subprocess.TimeoutExpired:
    print("error: the round passed its %g-minute limit; stopping it" % minutes, flush=True)
    os.killpg(p.pid, signal.SIGTERM)
    try: p.wait(timeout=60)
    except subprocess.TimeoutExpired: os.killpg(p.pid, signal.SIGKILL); p.wait()
    sys.exit(124)
PY
  exit $?
fi

# ---- inner layer: one attempt = fresh fetch, fresh worktree, full rebuild and checks; 3 = push rejected
echo "== voices round $(date '+%Y-%m-%d %H:%M %Z')${dry:+ (dry run)}"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/voices.XXXXXX") || exit 1
cleanup() { cd /; git -C "$repo" worktree remove --force "$tmp/wt" >/dev/null 2>&1; rm -rf "$tmp/wt"; git -C "$repo" worktree prune; }
trap 'cleanup; rm -rf "$tmp"' EXIT
trap 'exit 1' INT TERM

attempt() (
  wt="$tmp/wt"
  git -C "$repo" fetch -q origin main || { echo "error: fetch origin main failed"; exit 1; }
  git -C "$repo" worktree add -q --detach "$wt" origin/main || { echo "error: worktree add failed"; exit 1; }
  if [ -n "$overlay" ]; then
    for f in "$S" tools/voices_round.sh research-src/hub/registry.json; do
      [ -e "$overlay/$f" ] || continue
      if [ -d "$overlay/$f" ]; then mkdir -p "$wt/$f" && cp -R "$overlay/$f/." "$wt/$f/"; else cp "$overlay/$f" "$wt/$f"; fi
    done
    find "$wt/$S" -name __pycache__ -prune -exec rm -rf {} + 2>/dev/null
    echo "overlay: tool files copied from $overlay"
  fi
  cd "$wt" || exit 1
  # a block that fails inside update.py keeps its last good data and does not stop the round; anything else does
  python3 -B "$S/update.py" || { echo "error: update.py"; exit 1; }
  python3 -B "$S/assemble.py" || { echo "error: assemble.py (selfcheck)"; exit 1; }
  node "$S/build.mjs" || { echo "error: build.mjs"; exit 1; }
  node research-src/hub/build.mjs || { echo "error: hub build"; exit 1; }
  node check.js || { echo "error: check.js"; exit 1; }
  files="data/wall-street-voices.json research/wall-street-voices.html $S/inputs $S/review_queue.json research-src/hub/registry.json research/index.html"
  for f in $files; do [ -e "$f" ] && git add -A -- "$f"; done
  if git diff --cached --quiet; then echo "no change, nothing to publish"; exit 0; fi
  msg="data: wall street voices refresh $(date +%Y-%m-%d)"
  echo "would publish: $msg"; git diff --cached --stat | sed 's/^/  /'
  [ -n "$dry" ] && { echo "dry run: no commit, no push"; exit 0; }
  git -c user.name="Market Moods refresh (mini)" -c user.email="mac-mini@users.noreply.github.com" commit -q -m "$msg" || { echo "error: commit"; exit 1; }
  if git push -q origin HEAD:main; then echo "pushed"; exit 0; fi
  exit 3
)

attempt; rc=$?
if [ $rc -eq 3 ]; then
  echo "push rejected (main moved); running the whole round again from a fresh fetch"
  cleanup; attempt; rc=$?
  [ $rc -eq 3 ] && { echo "error: push rejected twice; giving up until the next run"; rc=1; }
fi
exit $rc
