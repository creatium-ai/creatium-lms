#!/bin/bash
# Sets the realm name for sign-in emails and the heading and line on Keycloak's pages.
# See docs/learner-themes.md.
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

# Match connectorName in apps/api/src/mcp/settings.ts. JavaScript trims nonbreaking spaces
# and the byte order mark too, and its word boundary counts only ASCII letters, digits and _.
apply_name() {
  local LC_ALL=C.UTF-8 name=$LMS_NAME spaces current
  printf -v spaces '[:space:]\u00a0\u2007\u202f\ufeff'
  name=${name#"${name%%[!$spaces]*}"}
  name=${name%"${name##*[!$spaces]}"}
  [[ -n "$name" ]] || return 0
  if [[ ! "$name" =~ (^|[^a-zA-Z0-9_])[Ll][Mm][Ss]$ ]]; then name+=' LMS'; fi

  # Use the mail script's JSON quoting. The name is plain text, even when it contains markup.
  # shellcheck source=deploy/keycloak/password-reset-mail.sh
  source "$(dirname "$0")/password-reset-mail.sh"
  name=$(json_text LMS_NAME "$name")
  current=$(admin get realms/lms --fields displayName)
  if [[ ! "$current" =~ \"displayName\"[[:space:]]*:[[:space:]]*"$name" ]]; then
    admin update realms/lms --merge -f - <<<"{\"displayName\": $name}"
    result=applied
  fi
}

# Plain words only: they end up in HTML, in a pattern where { and ' have a meaning, and in JSON.
plain() {
  local text=${1//[[:cntrl:]]/ }
  text=${text//&/\&amp;}
  text=${text//</\&lt;}
  text=${text//>/\&gt;}
  text=${text//\"/\&#34;}
  text=${text//\'/\&#39;}
  text=${text//\{/\&#123;}
  text=${text//\}/\&#125;}
  text=${text//\\/\&#92;}
  # Without the spaces around it, so only spaces is the same as empty.
  text=${text#"${text%%[! ]*}"}
  echo "${text%"${text##*[! ]}"}"
}

TEXTS=localization/en
HEADING=loginTitleHtml
# Tells a heading that was set here from one an administrator wrote in Keycloak.
MARK=lmsSignInWords

result=unchanged
if [[ -v LMS_NAME ]]; then
  apply_name
  # Setting the name alone must not remove a heading from an earlier start.
  if [[ ! -v LMS_SIGN_IN_TITLE && ! -v LMS_SIGN_IN_TEXT ]]; then
    echo "$result"
    exit
  fi
fi

title=$(plain "${LMS_SIGN_IN_TITLE:-}")
line=$(plain "${LMS_SIGN_IN_TEXT:-}")
now=$(admin get "$TEXTS")

if [[ "$now" == *"\"$HEADING\""* && "$now" != *"\"$MARK\""* ]]; then
  echo 'left alone: an administrator wrote a heading in Keycloak'
  exit
fi
if [[ -z "$title$line" ]]; then
  if [[ "$now" != *"\"$MARK\""* ]]; then
    echo "$result"
    exit
  fi
  if [[ "$now" == *"\"$HEADING\""* ]]; then admin delete "$TEXTS/$HEADING"; fi
  admin delete "$TEXTS/$MARK"
  echo 'turned off'
  exit
fi

# The same as in the theme's own messages, for the one of the two that is not set.
html="<b>{0}</b><p>${title:-Welcome back}</p>"
html+="<p>${line:-Courses, people and results in one place}</p>"
if [[ "$now" == *"\"$html\""* ]]; then
  echo "$result"
  exit
fi
admin create "$TEXTS" -f - <<<"{\"$HEADING\": \"$html\", \"$MARK\": \"on\"}"
echo applied
