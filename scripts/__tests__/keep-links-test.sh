#!/usr/bin/env bash
# On a running Keycloak: whether a person can have their account forget a company's sign-in
# service, before and after sign-in-services.mjs. The API trusts that link to say whose account
# it is. Needs curl, jq, Node, KC_BOOTSTRAP_ADMIN_PASSWORD and Keycloak on port 8080.
set +x
set -euo pipefail
cd "$(dirname "$0")/../.."

fail() { echo "FAIL: $*" >&2; exit 1; }
base=http://localhost:8080
realm=$base/realms/lms
admin=$base/admin/realms/lms
password=$(openssl rand -hex 16)
answer=$(mktemp)
trap 'rm -f "$answer"' EXIT

# Secrets go to curl on standard input, not on its command line.
token_of() {
  curl -sS -K - "$1/protocol/openid-connect/token" <<<"data = \"$2\"" | jq -er .access_token
}
as_admin() {
  local token
  token=$(token_of "$base/realms/master" "grant_type=password&client_id=admin-cli&username=admin&password=$KC_BOOTSTRAP_ADMIN_PASSWORD")
  curl -fsS -X "$1" -H 'Content-Type: application/json' ${3:+--data "$3"} \
    -K - "$admin$2" <<<"header = \"Authorization: Bearer $token\""
}
person_token() {
  token_of "$realm" "grant_type=password&client_id=links-probe&username=links@example.test&password=$password"
}
# Without the Accept header Keycloak answers with the page people see, whatever the method.
unlink() {
  curl -sS -o "$answer" -w '%{http_code}' -X DELETE -H 'Accept: application/json' \
    -K - "$realm/account/linked-accounts/north-sso" <<<"header = \"Authorization: Bearer $(person_token)\""
}

as_admin POST /clients '{"clientId":"links-probe","publicClient":true,"directAccessGrantsEnabled":true,"standardFlowEnabled":false,"fullScopeAllowed":true}'
as_admin POST /identity-provider/instances '{"alias":"north-sso","providerId":"oidc","enabled":true,"config":{"clientId":"x","clientSecret":"x","authorizationUrl":"https://north.example.test/a","tokenUrl":"https://north.example.test/t"}}'
as_admin POST /users "{\"username\":\"links@example.test\",\"email\":\"links@example.test\",\"emailVerified\":true,\"enabled\":true,\"firstName\":\"Link\",\"lastName\":\"Probe\",\"credentials\":[{\"type\":\"password\",\"value\":\"$password\",\"temporary\":false}]}"
user=$(as_admin GET '/users?username=links@example.test&exact=true' | jq -er '.[0].id')
link() { as_admin POST "/users/$user/federated-identity/north-sso" '{"identityProvider":"north-sso","userId":"n-1","userName":"n-1"}'; }
links() { as_admin GET "/users/$user/federated-identity" | jq length; }

echo '== As installed, a person can remove the link'
link
code=$(unlink)
[[ $code == 204 && $(links) == 0 ]] || fail "the probe cannot remove a link, so it proves nothing below: $code $(head -c 300 "$answer")"

echo '== Once the realm is ready for shared accounts, nobody can'
link
KEYCLOAK_ADMIN_TOKEN=$(token_of "$base/realms/master" "grant_type=password&client_id=admin-cli&username=admin&password=$KC_BOOTSTRAP_ADMIN_PASSWORD")
export KEYCLOAK_ADMIN_TOKEN
OIDC_ISSUER=$realm node scripts/sign-in-services.mjs
[[ $(OIDC_ISSUER=$realm node scripts/sign-in-services.mjs) == 'Nothing to add.' ]] || fail 'a second run changed something'
[[ $(OIDC_ISSUER=$realm node scripts/sign-in-services.mjs --list) == north-sso ]] || fail 'the service is not listed'
[[ $(OIDC_ISSUER=$realm node scripts/sign-in-services.mjs --accounts) == $'north-sso\nnorth-sso\t'"$user"$'\nend' ]] || fail 'the account of the service is not listed'
code=$(unlink)
[[ $code == 403 && $(links) == 1 ]] || fail "removing the link answered $code $(head -c 300 "$answer")"

probe=$(as_admin GET '/clients?clientId=links-probe' | jq -er '.[0].id')
as_admin DELETE "/clients/$probe"
as_admin DELETE /identity-provider/instances/north-sso
as_admin DELETE "/users/$user"
echo 'All passed.'
