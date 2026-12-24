#!/bin/bash
# Installs Open LMS on Google Cloud: one server in your own project, with HTTPS. For trials.
# Run it in Google Cloud Shell (the button in docs/deploy.md opens it there):
#
#   bash deploy/google-cloud/install.sh             install, or show the link of an install again
#   bash deploy/google-cloud/install.sh --restore   go back to one of the daily backups
#   bash deploy/google-cloud/install.sh --remove    delete everything it made, backups too
#
# Nothing has to be typed. ZONE, MACHINE and DISK_GB change where and how big, for example
# ZONE=europe-west1-b. NAME sets the server's name, to have more than one.
set -euo pipefail
cd "$(dirname "$0")/../.."

name=${NAME:-open-lms} machine=${MACHINE:-} disk=${DISK_GB:-30}
say() { printf '\n%s\n' "$*"; }
fail() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
# Without a person at the keyboard the first answer counts.
ask() {
  local answer=
  read -r -p "$1" answer || true
  printf '%s' "$answer"
}
command -v gcloud >/dev/null || fail 'Run this in Google Cloud Shell: https://shell.cloud.google.com'
[[ "$name" =~ ^[a-z]([a-z0-9-]{0,40}[a-z0-9])?$ ]] || fail 'NAME must be small letters, digits and dashes.'

project=${GOOGLE_CLOUD_PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}
if [[ -z "$project" || "$project" == '(unset)' ]]; then
  mapfile -t projects < <(gcloud projects list --format='value(projectId)' --sort-by=projectId)
  (( ${#projects[@]} )) || fail 'You have no Google Cloud project yet. Make one at https://console.cloud.google.com/projectcreate and run this again.'
  if (( ${#projects[@]} == 1 )); then
    project=${projects[0]}
  else
    say 'Which project should the LMS go in?'
    PS3='Type its number and press Enter: '
    select project in "${projects[@]}"; do [[ -z "$project" ]] || break; done
    [[ -n "$project" ]] || fail 'No project chosen.'
  fi
fi
gc() { gcloud --project="$project" --quiet "$@"; }
# For steps that change something. What Google says along the way is shown only when one fails.
change() {
  local said
  said=$(gc "$@" 2>&1 >/dev/null) || { printf '%s\n' "$said" >&2; return 1; }
}

# Networks, addresses and firewall rules take no labels, so their description says who made them.
mark='Made by the Open LMS installer'

# Lists what matches, and tries again for a moment: an answer that failed must not look like "nothing there".
look() {
  local kind=$1 filter=$2 format=$3 sort=${4:-name} tries=3
  while (( --tries )); do
    gc compute "$kind" list --filter="$filter" --sort-by="$sort" --format="value($format)" 2>/dev/null && return
    sleep 3
  done
  gc compute "$kind" list --filter="$filter" --sort-by="$sort" --format="value($format)" || fail 'Google Cloud did not answer. Run this again in a minute.'
}
find_server() { look instances "name=$name AND labels.app=open-lms" 'zone.basename()'; }
# Backups, and the disks they come from, carry the server's name as a label. They are looked up by the
# whole name, so --remove for "acme" never reaches the backups of "acme-2".
find_disk() { look disks "name=$name AND labels.lms=$name" 'zone.basename()'; }
ours() { look "$1" "name=$2 AND description='$mark'" "$3"; }

# Stops when the name belongs to something this installer did not make.
check_name() {
  local kind=$1 title=$2 found
  found=$(look "$kind" "name=$title AND NOT description='$mark'" 'name')
  [[ -z "$found" ]] ||
    fail "The project $project already has something called $title that this installer did not make. Choose another name, for example: NAME=my-lms bash deploy/google-cloud/install.sh"
}

remove() {
  local zone regions region rule network answer disk_zone schedules backups
  zone=$(find_server)
  regions=$(ours addresses "$name" 'region.basename()')
  rule=$(ours firewall-rules "$name-web" name)
  network=$(ours networks "$name" name)
  disk_zone=$(find_disk)
  schedules=$(ours resource-policies "$name-backups" 'region.basename()')
  backups=$(look snapshots "labels.lms~^$name\$" name)
  [[ -n "$zone$regions$rule$network$disk_zone$schedules$backups" ]] ||
    fail "This installer made nothing called $name in the project $project, so nothing was deleted."
  say "This deletes the server $name in the project $project, with every course, person and file in it and all its backups."
  echo 'It cannot be undone.'
  answer=$(ask 'Type delete to go on: ')
  [[ "$answer" == delete ]] || fail 'Nothing was deleted.'
  say 'Deleting it. This takes a few minutes.'
  if [[ -n "$zone" ]]; then change compute instances delete "$name" --zone="$zone"; fi
  # Usually gone with the server. A restore that broke off can leave it.
  disk_zone=$(find_disk)
  if [[ -n "$disk_zone" ]]; then change compute disks delete "$name" --zone="$disk_zone"; fi
  for region in $schedules; do change compute resource-policies delete "$name-backups" --region="$region"; done
  backups=$(look snapshots "labels.lms~^$name\$" name)
  if [[ -n "$backups" ]]; then
    # shellcheck disable=SC2086 # one word for each backup
    change compute snapshots delete $backups
  fi
  for region in $regions; do change compute addresses delete "$name" --region="$region"; done
  if [[ -n "$rule" ]]; then change compute firewall-rules delete "$name-web"; fi
  if [[ -n "$network" ]]; then change compute networks delete "$name"; fi
  say 'Everything is deleted. Google charges nothing more for it.'
}

choose_zone() {
  if [[ -n "${ZONE:-}" ]]; then return; fi
  say 'Where are most of your learners?'
  printf '  1  North America\n  2  Europe\n  3  Asia\n  4  Australia\n'
  case "$(ask 'Type a number, or press Enter for North America: ')" in
    2) ZONE=europe-west1-b ;;
    3) ZONE=asia-south1-a ;;
    4) ZONE=australia-southeast1-a ;;
    *) ZONE=us-central1-a ;;
  esac
}

# Makes the network and the address, or finds those of an install before. Sets $ip.
prepare_network() {
  local region=${ZONE%-*} network rule address
  network=$(ours networks "$name" name)
  [[ -n "$network" ]] ||
    change compute networks create "$name" --subnet-mode=auto --description="$mark"
  rule=$(ours firewall-rules "$name-web" name)
  [[ -n "$rule" ]] ||
    change compute firewall-rules create "$name-web" --network="$name" --allow=tcp:80,tcp:443,udp:443 \
      --source-ranges=0.0.0.0/0 --target-tags="$name" --description="$mark"
  # An address of its own, so the LMS keeps its name when the server restarts.
  address=$(look addresses "name=$name AND region:$region AND description='$mark'" name)
  [[ -n "$address" ]] ||
    change compute addresses create "$name" --region="$region" --description="$mark"
  ip=$(gc compute addresses describe "$name" --region="$region" --format='value(address)')
}

# Starts the server at $ip. What it is given says which disk it starts from.
start_server() {
  local code script
  code=$(openssl rand -hex 16)
  script=$(mktemp)
  # The server gets the same version of the files as this checkout.
  {
    echo '#!/bin/bash'
    echo "export PUBLIC_IP='$ip' SETUP_CODE='$code' OPEN_LMS_REF='$(git rev-parse HEAD 2>/dev/null || echo main)'"
    if [[ -n "${OPEN_LMS_VERSION:-}" ]]; then printf 'export OPEN_LMS_VERSION=%q\n' "$OPEN_LMS_VERSION"; fi
    cat deploy/one-click/server.sh
  } >"$script"
  # No service account: the server has no rights in your project.
  change compute instances create "$name" --zone="$ZONE" --machine-type="${machine:-e2-medium}" "$@" \
    --network="$name" --address="$ip" --tags="$name" --labels=app=open-lms --description="$mark" \
    --no-service-account --no-scopes --shielded-secure-boot \
    --metadata="enable-guest-attributes=TRUE,setup-code=$code" \
    --metadata-from-file="startup-script=$script"
  rm -f -- "$script"
}

create() {
  local ip
  check_name instances "$name"
  check_name networks "$name"
  check_name firewall-rules "$name-web"
  check_name addresses "$name"
  say "Google charges your project for this server, about 30 US dollars a month, until you delete it."
  ask 'Press Enter to install the LMS, or Ctrl+C to stop. ' >/dev/null
  say 'Making the server. This takes a minute.'
  prepare_network
  start_server --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
    --boot-disk-size="${disk}GB" --boot-disk-type=pd-balanced --boot-disk-device-name="$name"
}

# A copy of the whole disk every day: database, files, settings and keys. It stays in this project
# but off the server, for 14 days, also when the server is gone.
keep_backups() {
  local region=${ZONE%-*} schedule labels attached
  labels=$(gc compute disks describe "$name" --zone="$ZONE" --format='value(labels.lms)') || return
  [[ "$labels" == "$name" ]] ||
    change compute disks add-labels "$name" --zone="$ZONE" --labels="lms=$name" || return
  # A schedule that somebody chose stays.
  attached=$(gc compute disks describe "$name" --zone="$ZONE" --format='value(resourcePolicies)') || return
  if [[ -n "$attached" ]]; then return; fi
  schedule=$(ours resource-policies "$name-backups" name) || return
  [[ -n "$schedule" ]] ||
    change compute resource-policies create snapshot-schedule "$name-backups" --region="$region" \
      --daily-schedule --start-time=08:00 --max-retention-days=14 \
      --on-source-disk-delete=apply-retention-policy --storage-location="$region" \
      --snapshot-labels="lms=$name" --description="$mark" || return
  change compute disks add-resource-policies "$name" --zone="$ZONE" --resource-policies="$name-backups"
}

restore() {
  local backups=() dates=() list backup date zone server chosen='' answer ip
  list=$(look snapshots "labels.lms~^$name\$ AND status=READY" \
    "name,creationTimestamp.date('%d %B %Y at %H:%M UTC', tz=UTC),sourceDisk.scope(zones).segment(0)" ~creationTimestamp)
  while IFS=$'\t' read -r backup date zone; do
    [[ -z "$backup" ]] || { backups+=("$backup $zone"); dates+=("$date"); }
  done <<<"$list"
  (( ${#backups[@]} )) ||
    fail "There is no backup of $name in the project $project. The first one is made within a day of the install."
  say 'Which backup should the LMS go back to?'
  PS3='Type its number and press Enter: '
  select date in "${dates[@]}"; do
    [[ -z "$date" ]] || { chosen=${backups[REPLY - 1]}; break; }
  done || true
  [[ -n "$chosen" ]] || fail 'No backup chosen, so nothing was changed.'
  backup=${chosen% *} ZONE=${chosen#* }

  say "The LMS goes back to $date. It is closed for a few minutes."
  echo 'What was done in it since then is taken out. A backup of how it is now is made first, so you can come back to it.'
  answer=$(ask 'Type restore to go on: ')
  [[ "$answer" == restore ]] || fail 'Nothing was changed.'

  server=$(find_server)
  if [[ -n "$server" ]]; then
    ZONE=$server
    [[ -n "$machine" ]] ||
      machine=$(gc compute instances describe "$name" --zone="$ZONE" --format='value(machineType.basename())')
    say 'Closing the LMS and making a backup of how it is now.'
    change compute instances stop "$name" --zone="$ZONE"
  fi
  if [[ -n "$server$(find_disk)" ]]; then
    change compute snapshots create "$name-$(date -u +%Y%m%d-%H%M%S)" --source-disk="$name" \
      --source-disk-zone="$ZONE" --storage-location="${ZONE%-*}" --labels="lms=$name" \
      --description="$mark" || {
      if [[ -n "$server" ]]; then change compute instances start "$name" --zone="$ZONE"; fi
      fail 'Google Cloud could not make that backup, so nothing was changed. The LMS is as it was.'
    }
  fi
  # From here a run that breaks off can be started again: everything is in a backup.
  if [[ -n "$server" ]]; then change compute instances delete "$name" --zone="$ZONE"; fi
  if [[ -n "$(find_disk)" ]]; then change compute disks delete "$name" --zone="$ZONE"; fi
  say 'Making the server again from the backup.'
  prepare_network
  change compute disks create "$name" --zone="$ZONE" --source-snapshot="$backup" --type=pd-balanced \
    --labels="lms=$name" --description="$mark"
  start_server --disk="name=$name,device-name=$name,boot=yes,auto-delete=yes"
}

# The server says how far it is. Ends with its address in $web, or the reason why there is none.
wait_for_it() {
  local said='' last='' tries=180
  while (( tries-- )); do
    said=$(gc compute instances get-guest-attributes "$name" --zone="$ZONE" --query-path=open-lms/status \
      --format='value(value)' 2>/dev/null || true)
    if [[ "$said" != "$last" ]]; then
      last=$said
      case "$said" in
        'working '*) echo "  ${said#working }" ;;
        'ready '*)
          web=${said#ready }
          return
          ;;
        'failed '*) fail "${said#failed } $1" ;;
      esac
    fi
    sleep 5
  done
  fail "The server is still not ready. Run this again to go on waiting."
}

show_link() {
  local code
  code=$(gc compute instances describe "$name" --zone="$ZONE" --format=json |
    jq -r '.metadata.items[] | select(.key == "setup-code") | .value')
  say 'Your LMS is ready. Open this link to create your admin account:'
  printf '\n  %s/admin#setup=%s\n\n' "$web" "$code"
  echo 'Keep the link to yourself until you have made the account. It stops working after that.'
  echo "From then on, sign in at $web/admin"
}

turn_on_backups() {
  # Said, but no reason to keep the link back.
  keep_backups || say 'The daily backups could not be turned on. Run this again to try once more.'
}

web=
case "${1:-}" in
  '') ;;
  --restore)
    restore
    turn_on_backups
    say 'Starting the LMS.'
    wait_for_it 'To try again, run: bash deploy/google-cloud/install.sh --restore'
    say "Your LMS is back. Open $web"
    exit
    ;;
  --remove) remove; exit ;;
  *) fail "Unknown option $1. Use --restore, --remove, or nothing." ;;
esac

billing=$(gcloud billing projects describe "$project" --format='value(billingEnabled)' 2>/dev/null || true)
[[ "${billing,,}" != false ]] ||
  fail "The project $project has no billing account yet, and Google needs one for a server. Add it at https://console.cloud.google.com/billing/linkedaccount?project=$project and run this again."
say "Installing into the project $project."
echo 'Getting it ready. The first time this takes a minute or two.'
change services enable compute.googleapis.com ||
  fail "Google did not let $(gcloud config get-value account 2>/dev/null) install into the project $project. Open this with the Google account that owns the project, or choose another project."
ZONE_FOUND=$(find_server)
if [[ -n "$ZONE_FOUND" ]]; then
  ZONE=$ZONE_FOUND
  echo "The server $name is already there."
else
  choose_zone
  create
fi
turn_on_backups
say 'Installing the LMS. This takes 5 to 10 minutes. You can leave this open and come back.'
wait_for_it 'To start over, run: bash deploy/google-cloud/install.sh --remove'
show_link
