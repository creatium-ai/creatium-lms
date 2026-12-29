#!/bin/bash
# The server's part of the AWS install. template.yaml has the server run it every time it starts.
#
# Everything worth keeping goes on the data disk, which outlives the server. server.sh then installs
# the LMS as on any other cloud, and the stack is told how that ended: AWS shows it as complete only
# once the setup page answers. A new server that gets the disk of an old one goes on with its LMS.
#
# The template gives it DATA_DISK, COPY (the snapshot the disk was made from, or nothing), PUBLIC_IP,
# SIGNAL_URL and OPEN_LMS_REF.
set +x
# In one function, so a download that breaks off half way runs nothing.
main() {
  set -Eeuo pipefail
  umask 022
  local root=${OPEN_LMS_ROOT:-} # the tests give it a folder of their own
  local data=$root/srv/open-lms app=$root/opt/open-lms volumes=$root/var/lib/docker/volumes
  local here=$root/var/lib/open-lms # what is true of this server only
  local source=${OPEN_LMS_SOURCE:-https://raw.githubusercontent.com/creatium-ai/creatium-lms/${OPEN_LMS_REF:-main}}

  # The stack takes one answer. The reason shows up in its events, the data is for its outputs.
  # The log gets the reason alone, because everyone who may see the server in AWS can read that.
  tell() {
    echo "$(date -u +%T) $1: $2"
    if [[ -e "$here/told" ]]; then return; fi
    local reason
    reason=$(tr -d '\000-\037' <<<"$2" | sed 's/[\\"]/\\&/g')
    if printf '{"Status":"%s","UniqueId":"lms","Reason":"%s","Data":"%s"}' "$1" "$reason" "${3:-none}" |
      curl -fs -o /dev/null -m 20 --retry 8 --retry-all-errors -X PUT -H 'Content-Type:' --data-binary @- "$SIGNAL_URL"; then
      touch "$here/told"
    else
      echo 'The stack could not be told.'
    fi
  }
  fail() { tell FAILURE "$*"; exit 1; }
  trap 'tell FAILURE "A step on the server did not work. The system log of the server has the reason."' ERR

  mkdir -p "$here" "$data" "$app"
  mkdir -p -m 701 "$volumes"

  # AWS adds the disk while the server starts, under a name that can change. Its serial number is the
  # id of the disk without the dash.
  local device='' tries
  for (( tries = 120; tries > 0; tries-- )); do
    device=$(lsblk -dnro PATH,SERIAL | awk -v id="${DATA_DISK/-/}" '$2 == id {print $1}')
    if [[ -n "$device" ]]; then break; fi
    sleep 5
  done
  [[ -n "$device" ]] || fail "The data disk $DATA_DISK did not appear within 10 minutes."

  # A new disk of AWS holds zeros or random bytes, so its content does not prove that it is new. But a
  # disk of ours that lost its start still has spare copies of what ext4 keeps there. These are the
  # places of the first five, and every disk of 512 MB or more has the first one. What is printed
  # counts, because dumpe2fs also ends with an error when another part of the disk is lost.
  was_ours() {
    local at
    for at in 32768 98304 163840 229376 294912; do
      if [[ "$(dumpe2fs -h -o superblock=$at -o blocksize=4096 "$device" 2>/dev/null)" == *UUID* ]]; then return 0; fi
    done
    return 1
  }
  no_lms() { fail "The copy $COPY holds no finished LMS. Choose another one at Start from a copy."; }
  # Only a new disk is formatted: never one made from a copy, and never one with something known on it.
  local kind status=0
  kind=$(blkid -p -s TYPE -o value "$device") || status=$?
  if [[ "$status" == 2 ]] && ! was_ours; then
    [[ -z "${COPY:-}" ]] || no_lms
    mkfs.ext4 -q "$device"
  elif [[ "$kind" != ext4 ]]; then
    fail "The data disk $DATA_DISK holds something else than an LMS. Nothing on it was changed."
  fi

  keep() { grep -qxF "$1" "$root/etc/fstab" || echo "$1" >>"$root/etc/fstab"; }
  mounted() { mountpoint -q "$1" || mount "$1"; }
  local id
  id=$(blkid -p -s UUID -o value "$device")
  keep "UUID=$id /srv/open-lms ext4 defaults,nofail 0 2"
  keep '/srv/open-lms/app /opt/open-lms none bind,nofail 0 0'
  keep '/srv/open-lms/volumes /var/lib/docker/volumes none bind,nofail 0 0'
  mkdir -p "$root/etc/systemd/system/docker.service.d"
  cat >"$root/etc/systemd/system/docker.service.d/open-lms.conf" <<'CONF'
# Without the data disk Docker would start with an empty LMS.
[Unit]
RequiresMountsFor=/opt/open-lms /var/lib/docker/volumes
CONF
  systemctl daemon-reload
  mounted "$data"
  # From its first success on, an LMS always has one of these two. A failed install has neither.
  [[ -z "${COPY:-}" || -e "$data/app/ready" || -e "$data/names" ]] || no_lms
  mkdir -p "$data/app"
  mkdir -p -m 701 "$data/volumes"
  mounted "$app"
  mounted "$volumes"
  # The disk may have been made bigger in AWS.
  resize2fs "$device" >/dev/null 2>&1 || echo 'The data disk keeps its size.'
  # It waits for the disk, so after a late one it is not running yet.
  if systemctl cat docker.service >/dev/null 2>&1; then systemctl start docker.service; fi

  # Made here and not by the template, so it is in no parameter and no user data.
  if [[ ! -s "$data/setup-code" ]]; then
    (umask 077 && od -An -N16 -tx1 /dev/urandom | tr -d ' \n' >"$data/setup-code.new")
    mv "$data/setup-code.new" "$data/setup-code"
  fi

  value() { sed -n "s/^$1=//p" "$app/.env" 2>/dev/null || true; } # server.sh says what is missing
  if [[ ! -e "$here/finished" ]]; then
    if [[ -e "$app/ready" ]]; then
      # The LMS on this disk was installed by another server. Without the mark server.sh installs what
      # this one lacks, and keeps the data and the passwords. The names people know it by stay on the
      # disk until a server has finished, because this one may fail as well.
      printf '%s\n' "$(value SERVICE_URL_WEB)" "$(value SERVICE_URL_AUTH)" "$(value SCORM_CONTENT_ORIGIN)" >"$data/names.new"
      sync "$data/names.new" # a copy can be made at any moment
      mv "$data/names.new" "$data/names"
      rm "$app/ready"
    fi
    if [[ -e "$data/names" ]]; then
      { read -r LMS_WEB_URL; read -r KC_HOSTNAME; read -r SCORM_CONTENT_ORIGIN; } <"$data/names"
      # Names made from another address lead nowhere, so server.sh makes those again.
      if [[ "$LMS_WEB_URL" =~ ^https://learn\.[0-9-]+\.(sslip|nip)\.io$ && "$LMS_WEB_URL" != "https://learn.${PUBLIC_IP//./-}."* ]]; then
        unset LMS_WEB_URL KC_HOSTNAME SCORM_CONTENT_ORIGIN
      else
        export LMS_WEB_URL KC_HOSTNAME SCORM_CONTENT_ORIGIN
      fi
    fi
  fi

  if [[ ! -s "$here/server.sh" ]]; then
    curl -fsSL -m 30 --retry 10 --retry-delay 5 --retry-all-errors -o "$here/server.sh.new" \
      "$source/deploy/one-click/server.sh" || fail 'Could not download the installer from GitHub.'
    mv "$here/server.sh.new" "$here/server.sh"
  fi
  SETUP_CODE=$(<"$data/setup-code")
  # The images have the full commit as their tag, and pin.sh makes sure that they are there. Only a
  # template edited by hand, for a test of a commit without images, names another version.
  export SETUP_CODE PUBLIC_IP OPEN_LMS_DIR=$app REPORT_FILE=$here/status
  export OPEN_LMS_VERSION=${OPEN_LMS_VERSION:-${OPEN_LMS_REF:-main}}
  : >"$REPORT_FILE"
  # Shorter than the stack waits, so that a step that hangs still gets its name into the events.
  timeout -k 30 45m bash "$here/server.sh" || true
  local said
  said=$(<"$REPORT_FILE")
  case "$said" in
    'ready '*) ;;
    'failed '*) fail "${said#failed }" ;;
    *) fail "The install stopped, or took longer than 45 minutes. Its last step was: ${said#working }." ;;
  esac
  sync "$app/ready"
  touch "$here/finished"
  rm -f "$data/names"

  # The page the customer opens first. Asked on this server itself, as server.sh does.
  local web=${said#ready }
  curl -fsS -m 20 --retry 12 --retry-delay 5 --retry-all-errors -o /dev/null ${CURL_CA:+--cacert "$CURL_CA"} \
    --resolve "${web#https://}:443:127.0.0.1" "$web/admin" || fail 'The LMS runs, but its setup page does not answer.'
  tell SUCCESS 'The LMS is ready.' "${web#https://} $SETUP_CODE"
}
main
