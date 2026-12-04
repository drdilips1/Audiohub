#!/bin/zsh
# My debrid on a Mac without Docker: the qBittorrent Mac app (Web UI on port 8081) + this server.
#   cd ~/mydebrid && zsh start-mac.sh      (leave the window open; Ctrl+C stops it)
cd "$(dirname "$0")"
[ -f .env ] && { set -a; source ./.env; set +a; }
[ -n "$QBIT_PASS" ] || { echo "Put QBIT_PASS=your-qBittorrent-password in .env first"; exit 1; }
export QBIT_URL="${QBIT_URL:-http://127.0.0.1:8081}"
export QBIT_USER="${QBIT_USER:-admin}"
export DOWNLOADS="${DOWNLOADS:-$PWD/downloads}"
export DATA="${DATA:-$PWD/mydebrid-data}"
export DELETE_AFTER_DAYS="${DELETE_AFTER_DAYS:-14}"
TS_IP=$(/Applications/Tailscale.app/Contents/MacOS/Tailscale ip -4 2>/dev/null | head -1)
export PORT="${PORT:-8686}"
export PUBLIC_URL="${PUBLIC_URL:-http://${TS_IP:-<this-computer>}:$PORT}"
export SEVENZIP="${SEVENZIP:-$(command -v 7zz || command -v 7z || echo 7zz)}"
# Downloads on an external drive: start only while it's plugged in and mounted (else a stray
# /Volumes/<name> folder would be made and the drive could not mount there later).
case "$DOWNLOADS" in
  /Volumes/*)
    VOL="/Volumes/$(echo "$DOWNLOADS" | cut -d/ -f3)"
    mount | grep -q "on $VOL (" || { echo "$VOL is not mounted — plug it in (or run your home script) first"; exit 1; }
    ;;
esac
mkdir -p "$DOWNLOADS" "$DATA"
command -v "$SEVENZIP" >/dev/null || echo "(No 7-Zip found: zip / rar / 7z downloads won't be unpacked — brew install sevenzip)"
exec node server.mjs
