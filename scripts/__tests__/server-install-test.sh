#!/usr/bin/env bash
# Runs deploy/one-click/server.sh as a cloud does on a new server, and checks what a visitor gets.
# For a disposable machine only: it installs for real, under /opt, on ports 80 and 443.
# Pebble, Let's Encrypt's own test server, gives the certificates. It finds this machine's names in
# /etc/hosts.
set +x
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 022

fail() { echo "FAIL: $*" >&2; exit 1; }
[[ "${CI:-}" == true || "${SUDO_COMMAND:-}" == *server-install-test.sh* ]] || fail "for a disposable machine only"
dir=/opt/open-lms ip=203-0-113-7
web=learn.$ip.sslip.io auth=auth.$ip.sslip.io content=lms-content.$ip.nip.io
echo "127.0.0.1 $web $auth $content" >>/etc/hosts

work=$(mktemp -d)
chmod 755 "$work"
cleanup() {
  status=$?
  if [ "$status" -ne 0 ] && [ -e "$dir/server.yml" ]; then
    (cd "$dir" && docker compose ps -a && docker compose logs --no-color --tail 60) || true
    docker logs --tail 40 pebble || true
  fi
  exit "$status"
}
trap cleanup EXIT

pebble=ghcr.io/letsencrypt/pebble:2.10.3
: >"$work/pebble-config.json" # or Docker makes a folder of that name
docker create --name pebble --network host -e PEBBLE_VA_NOSLEEP=1 \
  -v "$work/pebble-config.json:/pebble-config.json:ro" "$pebble" -config /pebble-config.json >/dev/null
docker cp pebble:/test/certs/pebble.minica.pem "$work/pebble-ca.pem"
docker cp pebble:/test/config/pebble-config.json - | tar -xO |
  jq '.pebble.httpPort = 80 | .pebble.tlsPort = 443 |
    .pebble.certificate = "/test/certs/localhost/cert.pem" |
    .pebble.privateKey = "/test/certs/localhost/key.pem"' >"$work/pebble-config.json"
docker start pebble >/dev/null
curl -fsSk --retry 20 --retry-delay 1 --retry-all-errors https://localhost:15000/roots/0 >"$work/root.pem"

# The proxy reaches Pebble on the host, whose certificate is for "pebble" and "localhost".
export PUBLIC_IP=${ip//-/.} CURL_CA="$work/root.pem"
SETUP_CODE=$(openssl rand -hex 16)
export SETUP_CODE OPEN_LMS_SOURCE="file://$PWD"
mkdir -p "$dir"
cat >"$dir/own.yml" <<YAML
services:
  proxy:
    extra_hosts: ['pebble:host-gateway']
    # Some GitHub runners use port 443 on another local address.
    ports: !override ['127.0.0.1:80:80', '127.0.0.1:443:443']
    volumes: ['$work/pebble-ca.pem:/pebble-ca.pem:ro']
    environment:
      CADDY_GLOBAL_OPTIONS: |
        acme_ca https://pebble:14000/dir
        acme_ca_root /pebble-ca.pem
YAML
bash deploy/one-click/server.sh | tee "$work/said"

echo "== It ends with the address, and a second run changes nothing"
grep -q "ready: https://$web$" "$work/said" || fail "no address at the end"
before=$(sha256sum "$dir/.env")
bash deploy/one-click/server.sh >"$work/said"
grep -q "ready: https://$web$" "$work/said" || fail "a second run did not finish"
[ "$(sha256sum "$dir/.env")" = "$before" ] || fail "a second run changed the settings"

echo "== After a restart it says ready only once the LMS and sign-in answer again"
for part in web auth; do
  (cd "$dir" && docker compose stop "$part" >/dev/null 2>&1)
  bash deploy/one-click/server.sh >"$work/said" &
  restarted=$!
  sleep 12
  grep -q 'working: Starting the LMS' "$work/said" || fail "it does not say that the LMS is starting"
  ! grep -q 'ready:' "$work/said" || fail "it said ready while $part was down"
  (cd "$dir" && docker compose start "$part" >/dev/null 2>&1)
  wait "$restarted" || fail "it gave up on an LMS that came back"
  grep -q "ready: https://$web$" "$work/said" || fail "no address after a restart"
done

get() { curl -q -sS --max-time 20 --cacert "$work/root.pem" "$@"; }
echo "== The first visitor is asked to create the admin account, over HTTPS"
# Saved first: grep -q stops reading at its match, and under pipefail curl would then fail the check.
get "https://$web/admin" >"$work/page"
grep -q 'Create your admin account' "$work/page" || fail "the page is not there"
[ "$(get "https://$auth/realms/lms" | jq -r .realm)" = lms ] || fail "sign-in does not answer"
[ "$(get -o /dev/null -w '%{http_code}' "https://$auth/admin/master/console/")" = 404 ] || fail "the Keycloak console is open"
[ "$(get -o /dev/null -w '%{http_code}' "https://$content/me")" = 404 ] || fail "the course address does not answer"

echo "== Only the proxy has ports on the server, and only root can read the secrets"
open=$(docker ps --filter label=com.docker.compose.project=open-lms --format '{{.Ports}}' | grep -oE ':[0-9]+->' | sort -u | tr '\n' ' ')
[ "$open" = ':443-> :80-> ' ] || fail "open ports: $open"
secrets=$(stat -c '%a %U' "$dir" "$dir/.env" | tr '\n' ' ')
[ "$secrets" = '700 root 600 root ' ] || fail "others can read the secrets: $secrets"

echo "== Another server with the same data, as on AWS, keeps the LMS, its addresses and its passwords"
settings() { grep '^SERVICE_' "$dir/.env" | sort; }
before=$(settings)
(cd "$dir" && docker compose down >/dev/null 2>&1) # the volumes stay
rm "$dir/ready"
LMS_WEB_URL="https://$web" KC_HOSTNAME="https://$auth" SCORM_CONTENT_ORIGIN="https://$content" \
  REPORT_FILE="$work/report" bash deploy/one-click/server.sh >"$work/said"
[ "$(cat "$work/report")" = "ready https://$web" ] || fail "the report file does not say ready"
[ "$(settings)" = "$before" ] || fail "the addresses or passwords changed"
[ "$(get "https://$auth/realms/lms" | jq -r .realm)" = lms ] || fail "sign-in does not answer on the new server"
echo "Server install test passed."
