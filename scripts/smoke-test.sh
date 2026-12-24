#!/usr/bin/env bash
# Starts the built image the way the cluster does (read-only root, config.json mounted) and checks
# what the deployment relies on.
#
#   scripts/smoke-test.sh <image> [docker|podman]
set -euo pipefail
image=$1
engine=${2:-docker}
tmp=$(mktemp -d)
chmod 755 "$tmp"
echo '{"clientId":"smoke"}' >"$tmp/config.json"
chmod 644 "$tmp/config.json"
name="tonspur-smoke-$$"
trap '"$engine" rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT

"$engine" run -d --name "$name" --read-only --tmpfs /tmp:rw,mode=1777 \
  -v "$tmp:/etc/tonspur:ro" -p 127.0.0.1::8080 "$image" >/dev/null
base="http://$("$engine" port "$name" 8080/tcp | head -1)"
for _ in $(seq 50); do curl -fsS "$base/healthz" >/dev/null 2>&1 && break; sleep 0.2; done

fail() { echo "FAIL: $*" >&2; "$engine" logs "$name" >&2; exit 1; }
status() { curl -s -o /dev/null -w '%{http_code}' "$base$1"; }
has_header() { local h; h=$(curl -sI "$base$1"); grep -qi "^$2" <<<"$h" || fail "$1: header '$2' missing"; }

[ "$(curl -fsS "$base/healthz")" = ok ] || fail healthz
[ "$(curl -fsS "$base/config.json")" = '{"clientId":"smoke"}' ] || fail config.json
has_header /config.json 'cache-control: no-store'
has_header /config.json 'content-security-policy: default-src'
has_header /config.json 'content-type: application/json'
has_header / 'cache-control: no-cache'
has_header / 'x-frame-options: DENY'
has_header / 'content-security-policy: default-src'

html=$(curl -fsS "$base/")
for asset in app.js styles.css; do
  url=$(grep -o "/$asset?v=[0-9a-f]\{12\}" <<<"$html") || fail "$asset is not versioned"
  [ "$(status "$url")" = 200 ] || fail "$url not served"
done
# No pipe into grep -q: it closes early, and curl's write error fails the script (pipefail).
js=$(curl -fsS "$base/app.js")
grep -q "\.js?v=[0-9a-f]\{12\}['\"]" <<<"$js" || fail 'imports are not versioned'
[ "$(status /manifest.json)" = 200 ] || fail manifest.json
[ "$(status /missing.js)" = 404 ] || fail 'missing asset must be 404'
[ "$(status /callback)" = 200 ] || fail 'navigation path must serve the app'
echo 'smoke test passed'
