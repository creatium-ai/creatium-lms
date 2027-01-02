#!/bin/bash
# Installs Open LMS from ready images on a new Ubuntu or Debian server, with HTTPS. For trials.
# deploy/google-cloud/install.sh runs it as the server's startup script, and deploy/aws/start.sh runs
# it on AWS. On another cloud, paste this into the "user data" or "startup script" box when you
# create the server:
#
#   #!/bin/bash
#   export SETUP_CODE=<16 or more letters and digits that nobody can guess>
#   curl -fsSL https://raw.githubusercontent.com/creatium-ai/creatium-lms/main/deploy/one-click/server.sh | bash
#
# Then open https://learn.<IP address with dashes>.sslip.io/admin#setup=<your code>
#
# The addresses come from sslip.io and nip.io, which turn an IP address into names. For your own,
# point the names at the server first and also export LMS_WEB_URL and KC_HOSTNAME, and
# SCORM_CONTENT_ORIGIN for SCORM courses (docs/deploy.md).
#
# It is safe to run again: a finished install is left alone and a broken one goes on.
set +x
# In one function, so a download that breaks off half way runs nothing.
main() {
  set -Eeuo pipefail
  umask 022
  export HOME=${HOME:-/root} DEBIAN_FRONTEND=noninteractive
  local dir=${OPEN_LMS_DIR:-/opt/open-lms}
  local source=${OPEN_LMS_SOURCE:-https://raw.githubusercontent.com/creatium-ai/creatium-lms/${OPEN_LMS_REF:-main}}

  # Whoever runs this can name a file for how far it is, as AWS does. Google Cloud passes it on to
  # the installer that waits. Elsewhere nothing answers there.
  report() {
    echo "$(date -u +%T) $1: $2"
    if [[ -n "${REPORT_FILE:-}" ]]; then
      echo "$1 $2" >"$REPORT_FILE"
      return
    fi
    curl -fsS -m 3 -X PUT -H 'Metadata-Flavor: Google' --data "$1 $2" -o /dev/null \
      http://metadata.google.internal/computeMetadata/v1/instance/guest-attributes/open-lms/status 2>/dev/null || true
  }
  fail() { report failed "$*"; exit 1; }
  # Asked on this server itself, as some clouds do not let one reach its own public address.
  is_up() {
    curl -fs -m 10 -o /dev/null ${CURL_CA:+--cacert "$CURL_CA"} --resolve "${1#https://}:443:127.0.0.1" "$1$2"
  }
  trap 'report failed "An install step did not work. The log of the server has the reason."' ERR

  [[ $(id -u) == 0 ]] || fail "Run this as root."
  if [[ -e "$dir/ready" ]]; then
    local web auth tries
    web=$(<"$dir/ready")
    auth=$(sed -n 's/^SERVICE_URL_AUTH=//p' "$dir/.env")
    # After a restart, or on a server made from a backup, the LMS takes a moment to come up. Sign-in
    # is the last part, and nobody gets in without it.
    report working "Starting the LMS"
    for (( tries = 60; tries > 0; tries-- )); do
      if is_up "$web" /health && is_up "$auth" /realms/lms; then
        report ready "$web"
        return
      fi
      sleep 5
    done
    fail "The LMS does not answer. On the server, see: cd $dir && docker compose logs"
  fi
  local code=${SETUP_CODE:-}
  [[ "$code" =~ ^[A-Za-z0-9]{16,200}$ ]] || fail "Set SETUP_CODE to 16 or more letters and digits."
  command -v apt-get >/dev/null || fail "This needs Ubuntu or Debian."
  (( $(awk '/^MemTotal:/ {print $2}' /proc/meminfo) > 3500000 )) || fail "The server needs at least 4 GB of memory."
  # An install that was cut off has taken much of that space itself, and goes on with what is left.
  if [[ ! -e "$dir/secrets-made" ]] || ! docker compose version >/dev/null 2>&1; then
    (( $(df --output=avail -k / | tail -1) > 15000000 )) || fail "The server needs at least 15 GB of free disk space."
  fi

  report working "Installing Docker"
  apt-get -qq -o DPkg::Lock::Timeout=600 update
  apt-get -qq -o DPkg::Lock::Timeout=600 install -y ca-certificates curl openssl >/dev/null
  docker compose version >/dev/null 2>&1 || curl -fsSL https://get.docker.com | sh >/dev/null

  mkdir -p "$dir"
  chmod 700 "$dir" # it holds the secrets
  cd "$dir"
  local file
  for file in deploy/one-click/docker-compose.yml deploy/compose/Caddyfile deploy/compose/https-proxy.sh; do
    curl -fsSL --retry 5 --retry-all-errors -o "${file##*/}" "$source/$file" || fail "Could not download $file."
  done
  cat >server.yml <<'YAML'
# On top of docker-compose.yml: the HTTPS proxy, and the first admin's account made in the browser.
services:
  api:
    environment:
      # Named only because docker-compose.yml asks for one. The page makes the account.
      BOOTSTRAP_ADMIN_EMAIL: ''
      FIRST_ADMIN_PAGE: 'true'
      FIRST_ADMIN_CODE: ${SETUP_CODE:?}
      SCORM_CONTENT_ORIGIN: ${SCORM_CONTENT_ORIGIN:-}
      # The rest needs no more than an admin who turns it on in Settings, so nobody edits this file.
      SCIM_BASE_URL: ${SERVICE_URL_WEB}/scim/v2
      LMS_PUBLIC_URL: ${SERVICE_URL_WEB}
      LTI_KEY_ENCRYPTION_KEY: ${LTI_KEY_ENCRYPTION_KEY:?}
      CONTEXT_INSTALL_MODE: connected
  web:
    environment:
      # Settings > Sign-in shows it to copy into a directory.
      SCIM_BASE_URL: ${SERVICE_URL_WEB}/scim/v2
  auth:
    environment:
      BOOTSTRAP_ADMIN_EMAIL: ''
      FIRST_ADMIN_PASSWORD: ''
    networks:
      default:
        aliases: [keycloak] # its name in the Caddyfile
  proxy:
    restart: unless-stopped
    image: caddy:2.11.9
    entrypoint: ['/bin/sh', '/https-proxy.sh']
    volumes:
      - ./https-proxy.sh:/https-proxy.sh:ro
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - proxy:/data
    environment:
      LMS_WEB_URL: ${SERVICE_URL_WEB:?}
      KC_HOSTNAME: ${SERVICE_URL_AUTH:?}
      KC_PROXY_HEADERS: xforwarded
      SCORM_CONTENT_ORIGIN: ${SCORM_CONTENT_ORIGIN:-}
      TLS_CERT_DIR: ''
      KEYCLOAK_ADMIN_FROM: 127.0.0.1
    ports: ['80:80', '443:443', '443:443/udp']
volumes:
  proxy:
YAML

  put() {
    sed -i "/^$1=/d" .env
    chmod 600 .env # some versions of sed give the new file the usual permissions
    printf '%s=%s\n' "$1" "$2" >>.env
  }
  has() { grep -qs "^$1=." .env; }
  # secrets-made lists the secrets that were made. An empty one is from before it did, when there were
  # only the first seven. One that a newer compose file asks for goes in `later`.
  local first='SERVICE_PASSWORD_DB SERVICE_PASSWORD_FILES SERVICE_PASSWORD_KEYCLOAK SERVICE_PASSWORD_FIRSTADMIN
    SERVICE_PASSWORD_INVITES SERVICE_REALBASE64_INSTALLKEY LTI_KEY_ENCRYPTION_KEY'
  local later='' name made=''
  if [[ -e secrets-made ]]; then
    made=$(<secrets-made)
    made=${made:-$first}
  else
    (umask 077 && : >.env)
  fi
  for name in $first $later; do
    if has "$name"; then continue; fi
    # The data is locked with the old one, so another would only hide what is wrong.
    if grep -qw "$name" <<<"$made"; then
      fail "The settings of this LMS have lost $name, and its data cannot be used without it. Go back to a backup."
    fi
    case "$name" in
      SERVICE_PASSWORD_*) put "$name" "$(openssl rand -hex 24)" ;;
      *) put "$name" "$(openssl rand -base64 32)" ;;
    esac
  done
  has BOOTSTRAP_ADMIN_EMAIL || put BOOTSTRAP_ADMIN_EMAIL made-in-the-browser
  has OPEN_LMS_VERSION || put OPEN_LMS_VERSION "${OPEN_LMS_VERSION:-main}"
  has COMPOSE_PROJECT_NAME || put COMPOSE_PROJECT_NAME open-lms
  sync .env # before the list, or a power cut could look like a lost secret
  printf '%s\n' $first $later >secrets-made.new
  mv secrets-made.new secrets-made
  # The files above are of one commit, so on the disk of an older LMS the images must follow too.
  if [[ -n "${OPEN_LMS_VERSION:-}" ]]; then put OPEN_LMS_VERSION "$OPEN_LMS_VERSION"; fi
  put SETUP_CODE "$code"
  # Changes of your own go in own.yml, which nothing here writes to.
  local files=docker-compose.yml:server.yml
  [[ ! -e own.yml ]] || files+=:own.yml
  put COMPOSE_FILE "$files"

  use_names() {
    put SERVICE_URL_WEB "$1"
    put SERVICE_URL_AUTH "$2"
    put SCORM_CONTENT_ORIGIN "$3"
    web=$1 auth=$2 content=$3
  }
  # Asked on this server itself, as some clouds do not let one reach its own public address.
  answers() {
    local host=${1#https://}
    curl -sS -m 10 -o /dev/null ${CURL_CA:+--cacert "$CURL_CA"} --resolve "$host:443:127.0.0.1" "$1/" 2>/dev/null
  }
  has_certificates() {
    local tries=${1:-30} name
    while (( tries-- )); do
      for name in "$web" "$auth" $content; do
        answers "$name" || { sleep 5; continue 2; }
      done
      return 0
    done
    return 1
  }

  report working "Getting the certificates for HTTPS"
  local web auth content
  if [[ -n "${LMS_WEB_URL:-}${KC_HOSTNAME:-}" ]]; then
    [[ -n "${LMS_WEB_URL:-}" && -n "${KC_HOSTNAME:-}" ]] || fail "Set both LMS_WEB_URL and KC_HOSTNAME, or neither."
    use_names "$LMS_WEB_URL" "$KC_HOSTNAME" "${SCORM_CONTENT_ORIGIN:-}"
    docker compose up -d --no-deps --quiet-pull proxy
    has_certificates 60 || fail "No certificate for $web and $auth. Do both names point at this server, with ports 80 and 443 open?"
  else
    local ip=${PUBLIC_IP:-}
    [[ -n "$ip" ]] || ip=$(curl -4fsS --retry 5 https://api.ipify.org) || fail "Could not find the server's public address."
    [[ "$ip" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || fail "Could not find the server's public address."
    ip=${ip//./-}
    # Everyone shares these two names, and Let's Encrypt limits how many certificates each gets a
    # week, so the second is there for when the first is used up. Courses run on the other one: their
    # address must share nothing with the LMS's.
    local pair found=
    for pair in 'sslip.io nip.io' 'nip.io sslip.io'; do
      use_names "https://learn.$ip.${pair% *}" "https://auth.$ip.${pair% *}" "https://lms-content.$ip.${pair#* }"
      docker compose up -d --no-deps --quiet-pull proxy
      if has_certificates 30; then found=yes; break; fi
      # The LMS itself needs two of the three. Without the third only SCORM courses stay off.
      if answers "$web" && answers "$auth"; then
        use_names "$web" "$auth" ''
        found=yes
        break
      fi
    done
    [[ -n "$found" ]] || fail "No certificate arrived. Are ports 80 and 443 open to everyone?"
  fi

  report working "Downloading and starting the LMS"
  docker compose pull -q || fail "Could not download the LMS."
  docker compose up -d --wait --wait-timeout 900 || fail "The LMS did not start. On the server, see: cd $dir && docker compose logs"

  report working "Waiting for sign-in"
  local tries
  # The browser page can only make an account once this is done. A second start may not say it again.
  for (( tries = 36; tries > 0; tries-- )); do
    if [[ "$(docker compose logs auth 2>/dev/null)" == *'LMS invite client applied.'* ]]; then break; fi
    sleep 5
  done
  curl -fs --retry 12 --retry-delay 5 --retry-all-errors -m 10 -o /dev/null ${CURL_CA:+--cacert "$CURL_CA"} \
    --resolve "${web#https://}:443:127.0.0.1" "$web/health" || fail "The LMS runs, but its address does not answer."
  echo "$web" >ready
  report ready "$web"
}
main
