#!/usr/bin/env bash
# Sign-in passes with and without emailed codes on the Keycloak image we publish.
# Needs Docker, Python, curl and openssl, and ports 8025 and 8080.
set +x
set -euo pipefail
cd "$(dirname "$0")/../.."

image=lms-keycloak-email-code net=lms-email-code
KEYCLOAK_ADMIN_PASSWORD=$(openssl rand -hex 16)
KC_BOOTSTRAP_ADMIN_PASSWORD=$KEYCLOAK_ADMIN_PASSWORD
SIGN_IN_ACCOUNTS_CLIENT_SECRET=$(openssl rand -hex 32)
export KEYCLOAK_ADMIN_PASSWORD KC_BOOTSTRAP_ADMIN_PASSWORD SIGN_IN_ACCOUNTS_CLIENT_SECRET LMS_EMAIL_CODE
export TEST_KEYCLOAK_CONTAINER=$net-keycloak

cleanup() {
  local status=$?
  # Keep addresses, codes, links and passes out of failure logs.
  if (( status != 0 )); then
    docker logs --tail 60 "$net-keycloak" 2>&1 |
      sed -E -e 's#https?://[^ "]+#[link]#g' -e 's#[^ "=,<>]+(@|%40)[^ "=,<>]+#[address]#g' \
        -e 's#[A-Za-z0-9_.-]{40,}#[removed]#g' -e 's#\b[0-9]{6}\b#[digits]#g' || true
  fi
  docker stop "$net-keycloak" "$net-mail" >/dev/null 2>&1 || true
  docker container rm "$net-keycloak" "$net-mail" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker build -q -f deploy/docker/keycloak.Dockerfile -t "$image" . >/dev/null
docker network create "$net" >/dev/null
docker run -d --name "$net-mail" --network "$net" --network-alias mail \
  -p 127.0.0.1:8025:8025 axllent/mailpit:v1.35.1 >/dev/null

# The provider reads LMS_EMAIL_CODE at startup. Reuse the image, port and mail catcher.
for LMS_EMAIL_CODE in true false; do
  echo "Testing sign-in with LMS_EMAIL_CODE=$LMS_EMAIL_CODE"
  docker run -d --name "$net-keycloak" --network "$net" -p 127.0.0.1:8080:8080 \
    -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD \
    -e SIGN_IN_ACCOUNTS_CLIENT_SECRET -e LMS_EMAIL_CODE -e REQUIRE_ADMIN_MFA=true \
    "$image" start-dev --import-realm >/dev/null
  timeout 240 bash -c 'until curl -sf -o /dev/null http://localhost:8080/realms/lms; do sleep 2; done'
  bash scripts/__tests__/wait-for-code-step.sh 'turned on' "$net-keycloak"
  # The rest then also shows that sign-in and its set-up pages still work on that realm.
  bash scripts/__tests__/keep-links-test.sh
  python3 -u scripts/__tests__/email-code-test.py
  docker stop "$net-keycloak" >/dev/null
  docker container rm "$net-keycloak" >/dev/null
done
