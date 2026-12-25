#!/bin/bash
# Takes the code of an authenticator app out of signing in and out of "Forgot password?" while
# REQUIRE_ADMIN_MFA is off, and puts it back once it is on. Runs at every start that has the setting.
# Nobody's authenticator or role is removed. See "Two-step sign-in for admins" in docs/deploy.md.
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
  kcadm.sh "$verb" "$@" --no-config --server "${KEYCLOAK_URL:-http://localhost:8080}" \
    --realm master --user "${KEYCLOAK_ADMIN_USER:-admin}" -r lms
}

# Says that the step was taken out here, so a step someone turned off by hand is never turned on.
# password-reset-flow.sh reads it too. It says `changing` from before the first part is switched until
# after the last one, either way. Everyone who reads it then still goes by the stricter rule, and the
# next start finishes what this one did not.
MARK=lms.authenticator-step
SETUP=authentication/required-actions/CONFIGURE_TOTP
# Whole flows of our own | the parts of them that ask for a code, or refuse an admin without one.
PARTS=(
  'LMS browser|LMS admin OTP|LMS voluntary OTP'
  'LMS after SSO|LMS SSO admin OTP|LMS SSO voluntary OTP'
  'LMS reset password|LMS reset code|LMS reset admin without a code'
)

realm=$(admin get realms/lms)
realm_has() { [[ "$realm" =~ \"$1\"[[:space:]]*:[[:space:]]*$2 ]]; }
mark_is() { realm_has "${MARK//./\\.}" "\"$1\""; }
set_mark() { admin update realms/lms -s "attributes.\"$MARK\"=$1"; }

changed=0

# switch FROM TO: any other requirement was chosen by an administrator, and stays.
switch() {
  local from=$1 to=$2 flows row top one other address found id requirement priority name
  flows=$(admin get authentication/flows --fields alias --format csv --noquotes)
  for row in "${PARTS[@]}"; do
    IFS='|' read -r top one other <<<"$row"
    # An older realm may lack the flow for schools, or the one for a new password.
    if ! grep -Fxq "$top" <<<"$flows"; then continue; fi
    address="authentication/flows/${top// /%20}/executions"
    found=$(admin get "$address" --format csv --noquotes --fields id,requirement,priority,displayName)
    while IFS=, read -r id requirement priority name; do
      if [[ "$requirement" != "$from" || ( "$name" != "$one" && "$name" != "$other" ) ]]; then continue; fi
      admin update "$address" -f - \
        <<<"{ \"id\": \"$id\", \"requirement\": \"$to\", \"priority\": $priority }"
      changed=1
    done <<<"$found"
  done
}

# An account can still have to set up an authenticator. Keycloak skips that while it is disabled.
set_up() {
  local wanted=$1 now
  now=$(admin get "$SETUP")
  if [[ "$now" =~ \"enabled\"[[:space:]]*:[[:space:]]*$wanted ]]; then return; fi
  admin update "$SETUP" -s "enabled=$wanted"
  changed=1
}

# The same rule as in the API: once set, only `false` means off.
if [[ -n "${REQUIRE_ADMIN_MFA:-}" && "$REQUIRE_ADMIN_MFA" != false ]]; then
  if ! mark_is off && ! mark_is changing; then
    echo unchanged
    exit
  fi
  if ! mark_is changing; then set_mark changing; fi
  switch DISABLED CONDITIONAL
  set_up true
  set_mark on
  echo 'turned on'
  exit
fi

if ! realm_has browserFlow '"LMS browser"'; then
  echo 'left alone: the realm has sign-in steps of its own'
  exit
fi
if ! mark_is off && ! mark_is changing; then set_mark changing; fi
switch CONDITIONAL DISABLED
set_up false
if ! mark_is off; then
  set_mark off
  changed=1
fi
if (( changed )); then echo 'turned off'; else echo unchanged; fi
