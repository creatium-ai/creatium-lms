#!/usr/bin/env bash
# Disposable directory and realm. Never point this test at a deployed Keycloak.
set -euo pipefail
cd "$(dirname "$0")/../.."

source scripts/__tests__/ldap-test-common.sh
export LDAP_ADMIN_PASSWORD LDAP_CONFIG_PASSWORD
LDAP_ADMIN_PASSWORD=$(openssl rand -hex 16)
LDAP_CONFIG_PASSWORD=$(openssl rand -hex 16)
compose+=(-f deploy/compose/ldap-test.yml --profile ldap-test)
trap '"${compose[@]}" down -v --remove-orphans' EXIT
"${compose[@]}" up -d --wait --wait-timeout 300 keycloak openldap

# The fixture contains no credentials. Set Alice's password only inside this test.
"${compose[@]}" exec -T -e LDAP_TEST_PASSWORD openldap sh -es <<'EOF'
ldappasswd -x -H ldap://openldap:1389 -D cn=admin,dc=example,dc=test \
  -w "$LDAP_ADMIN_PASSWORD" -s "$LDAP_TEST_PASSWORD" uid=alice,ou=people,dc=example,dc=test
EOF

login_admin
export LDAP_CONNECTION_URL=ldap://openldap:1389 LDAP_VENDOR=openldap
export LDAP_BIND_DN=cn=readonly,dc=example,dc=test
export LDAP_USERS_DN=ou=people,dc=example,dc=test LDAP_GROUPS_DN=ou=groups,dc=example,dc=test

echo 'Applying the provider and checking the initial group and full user sync'
sync=$(node scripts/apply-ldap.mjs)
provider=$(jq -er 'select(.groups.added + .groups.updated == 1 and .users.added == 2) | .providerId' <<<"$sync")
alice=$(alice_id "$provider")
check_membership "$alice"

echo 'Checking the web client and signing in through a disposable client'
create_test_client
check_sign_in "$alice"

echo 'Listing the accounts of the directory, which the LMS keeps before it is unlinked'
accounts=$(OIDC_ISSUER="$KEYCLOAK_URL/realms/lms" node scripts/sign-in-services.mjs --accounts)
grep -qxF "directory:$provider"$'\t'"$alice" <<<"$accounts"
[[ $(tail -n 1 <<<"$accounts") == end ]]

echo 'Unlinking the directory leaves an account with no password and no sign of where it came from'
admin "users/$alice" | jq -e '.federationLink and .attributes.LDAP_ID' >/dev/null
admin "user-storage/$provider/unlink-users" -X POST
# docs/deploy.md has administrators keep the accounts first because of this.
admin "users/$alice" | jq -e '(.federationLink or .attributes) | not' >/dev/null
admin "users/$alice/credentials" | jq -e 'length == 0' >/dev/null
assert_denied alice "$LDAP_TEST_PASSWORD"
echo 'LDAP sign-in passed.'
