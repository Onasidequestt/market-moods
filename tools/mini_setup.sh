#!/bin/sh
# Make this Mac the whole Market Moods host: refresh jobs + the web server, as launchd agents (no sudo).
# usage (from the repo folder):  sh tools/mini_setup.sh          install / reinstall
#                                sh tools/mini_setup.sh --remove  take every job off
# Jobs: market (every 2 min while NYSE is open), companies (15 min, NYSE open), economy (3 min while futures trade),
# web (serves the page on port 8080), awake (keeps the Mac from idle-sleeping).
# Rounds run with MM_LOCAL=1: data is written to disk and served from here; nothing is committed or pushed.
# ponytail: plain python http.server on the LAN, no TLS. Ceiling: fine for one office screen / a few viewers.
# Upgrade path: a Cloudflare Tunnel (cloudflared) in front of :8080 for a public https address.
set -e
cd "$(dirname "$0")/.."; R=$(pwd -P); LA="$HOME/Library/LaunchAgents"; LOG="$R/logs"; PORT=${MM_PORT:-8080}
JOBS="market companies economy web awake"
for j in $JOBS; do launchctl bootout "gui/$(id -u)/com.marketmoods.$j" 2>/dev/null || true; rm -f "$LA/com.marketmoods.$j.plist"; done
[ "$1" = --remove ] && { echo "removed all Market Moods jobs"; exit 0; }

PY=$(command -v python3) || { echo "Python 3 missing: run 'xcode-select --install', then this again."; exit 1; }
NODE=$(command -v node) || { echo "Node missing: install the LTS from https://nodejs.org, then run this again."; exit 1; }
"$PY" fetch.py --selfcheck >/dev/null || { echo "fetch.py selfcheck failed"; exit 1; }

# serve only the page's own files (never HANDOFF, plans or client mail)
rm -rf site; mkdir -p site "$LOG" "$LA"
for f in index.html economy.html theory.html mood.js data assets research; do ln -s "$R/$f" "site/$f"; done

PATHS="$(dirname "$PY"):$(dirname "$NODE"):/usr/bin:/bin:/usr/sbin:/sbin"
job() {  # name, interval seconds (0 = keep alive), shell command
  if [ "$2" = 0 ]; then when="<key>KeepAlive</key><true/>"; else when="<key>StartInterval</key><integer>$2</integer>"; fi
  cat > "$LA/com.marketmoods.$1.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>com.marketmoods.$1</string>
<key>ProgramArguments</key><array><string>/bin/sh</string><string>-c</string><string>$3</string></array>
<key>WorkingDirectory</key><string>$R</string>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>$PATHS</string><key>MM_LOCAL</key><string>1</string></dict>
$when<key>RunAtLoad</key><true/>
<key>StandardOutPath</key><string>$LOG/$1.log</string><key>StandardErrorPath</key><string>$LOG/$1.log</string>
</dict></plist>
EOF
  launchctl bootstrap "gui/$(id -u)" "$LA/com.marketmoods.$1.plist"
}
job market    120 "python3 fetch.py --market-open && tools/market_round.sh"
job companies 900 "python3 fetch.py --market-open && tools/companies_round.sh"
job economy   180 "python3 fetch.py --econ-open && tools/economy_round.sh"
job web       0   "exec python3 -m http.server $PORT --directory site"
job awake     0   "exec caffeinate -i"

sleep 2
curl -sf -o /dev/null "http://localhost:$PORT/index.html" || { echo "web server did not answer on :$PORT, see $LOG/web.log"; exit 1; }
ip=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "<this Mac's IP>")
echo "Market Moods is running on this Mac."
echo "  On this Mac:            http://localhost:$PORT"
echo "  On the office network:  http://$ip:$PORT"
echo "  Logs: $LOG    Remove: sh tools/mini_setup.sh --remove"
