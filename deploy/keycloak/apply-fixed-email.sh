#!/bin/bash
# Lets only an administrator change the email of an account in a running lms realm. The LMS knows
# people by it. New realms get the same from lms-realm.json. See docs/deploy.md.
set +x
set -euo pipefail
shopt -s inherit_errexit

fail() { echo "ERROR: $*" >&2; exit 1; }

# kcadm reads KC_CLI_PASSWORD, so the password is never on a command line. No token is kept on disk.
[[ -n "${KC_CLI_PASSWORD:-}" ]] || fail "Set KC_CLI_PASSWORD to the administrator's password"
PATH="$PATH:/opt/keycloak/bin"
admin() {
  local verb=$1
  shift
  kcadm.sh "$verb" users/profile "$@" --no-config --server "${KEYCLOAK_URL:-http://localhost:8080}" \
    --realm master --user "${KEYCLOAK_ADMIN_USER:-admin}" -r lms
}

# Keycloak's image has no JSON tool. Only the line that says who may edit the email changes, so
# whatever else an administrator set in the profile stays.
fixed() {
  local line name='' found=0
  local named='^[[:space:]]*"name"[[:space:]]*:[[:space:]]*"([^"]*)"' edit='^([[:space:]]*"edit"[[:space:]]*:[[:space:]]*)\[[^]]*\](,?)[[:space:]]*$'
  while IFS= read -r line; do
    if [[ "$line" =~ $named ]]; then name=${BASH_REMATCH[1]}; fi
    if [[ "$name" == email && "$line" =~ $edit ]]; then
      line="${BASH_REMATCH[1]}[ \"admin\" ]${BASH_REMATCH[2]}"
      found=1
    fi
    printf '%s\n' "$line"
  done
  (( found ))
}

now=$(admin get)
wanted=$(fixed <<<"$now") || fail 'no line in the user profile says who may edit the email'
if [[ "$wanted" == "$now" ]]; then
  echo unchanged
  exit
fi
admin update -f - <<<"$wanted"
[[ "$(admin get)" == "$wanted" ]] || fail 'the user profile was not saved as asked'
echo applied
