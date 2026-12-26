#!/bin/sh
# Renders every example through a real Kroki gateway. Needs Docker, curl and xmllint.
set -eu
cd "$(dirname "$0")/.."
url=${KROKI_URL:-http://localhost:8000}
out=$(mktemp -d)
trap 'docker compose down --timeout 10 >/dev/null 2>&1; rm -rf "$out"' EXIT

docker compose up --build --detach
tries=0
until curl -fsS "$url/health" 2>/dev/null | grep -q '"pele"'; do
  tries=$((tries + 1))
  if [ "$tries" -ge 60 ]; then
    echo "The companion did not register with the gateway." >&2
    docker compose logs >&2
    exit 1
  fi
  sleep 1
done

for file in examples/*.mmd; do
  curl -fsS -H 'Content-Type: text/plain' --data-binary "@$file" -o "$out/diagram.svg" "$url/pele/svg"
  xmllint --noout "$out/diagram.svg"
  echo "ok $file"
done

status=$(printf 'flowchart LR\n  A --> B[[' |
  curl -sS -H 'Content-Type: text/plain' --data-binary @- -o "$out/error" -w '%{http_code}' "$url/pele/svg")
[ "$status" = 400 ] && grep -q 'Parse error on line 2' "$out/error"
echo "ok syntax error"

docker compose stop pele
status=$(curl -sS -H 'Content-Type: text/plain' -d 'flowchart LR' -o /dev/null -w '%{http_code}' "$url/pele/svg")
[ "$status" = 404 ]
echo "ok unregistered on shutdown"
