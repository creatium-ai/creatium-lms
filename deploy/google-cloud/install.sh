#!/bin/bash
# Installs Open LMS on Google Cloud: one server in your own project, with HTTPS. For trials.
# Run it in Google Cloud Shell (the button in docs/deploy.md opens it there):
#
#   bash deploy/google-cloud/install.sh             install, or show the link of an install again
#   bash deploy/google-cloud/install.sh --remove    delete everything it made
#
# Nothing has to be typed. ZONE, MACHINE and DISK_GB change where and how big, for example
# ZONE=europe-west1-b. NAME sets the server's name, to have more than one.
set -euo pipefail
cd "$(dirname "$0")/../.."

name=${NAME:-open-lms} machine=${MACHINE:-e2-medium} disk=${DISK_GB:-30}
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

# Networks, addresses and firewall rules take no labels, so their description says who made them.
mark='Made by the Open LMS installer'

# Lists what matches, and tries again for a moment: an answer that failed must not look like "nothing there".
look() {
  local kind=$1 filter=$2 format=$3 tries=3
  while (( --tries )); do
    gc compute "$kind" list --filter="$filter" --format="value($format)" 2>/dev/null && return
    sleep 3
  done
  gc compute "$kind" list --filter="$filter" --format="value($format)" || fail 'Google Cloud did not answer. Run this again in a minute.'
}
find_server() { look instances "name=$name AND labels.app=open-lms" 'zone.basename()'; }
ours() { look "$1" "name=$2 AND description='$mark'" "$3"; }

# Stops when the name belongs to something this installer did not make.
check_name() {
  local kind=$1 title=$2 found
  found=$(look "$kind" "name=$title AND NOT description='$mark'" 'name')
  [[ -z "$found" ]] ||
    fail "The project $project already has something called $title that this installer did not make. Choose another name, for example: NAME=my-lms bash deploy/google-cloud/install.sh"
}

remove() {
  local zone regions region rule network answer
  zone=$(find_server)
  regions=$(ours addresses "$name" 'region.basename()')
  rule=$(ours firewall-rules "$name-web" name)
  network=$(ours networks "$name" name)
  [[ -n "$zone$regions$rule$network" ]] ||
    fail "This installer made nothing called $name in the project $project, so nothing was deleted."
  say "This deletes the server $name in the project $project, with every course, person and file in it."
  echo 'It cannot be undone.'
  answer=$(ask 'Type delete to go on: ')
  [[ "$answer" == delete ]] || fail 'Nothing was deleted.'
  if [[ -n "$zone" ]]; then gc compute instances delete "$name" --zone="$zone"; fi
  for region in $regions; do gc compute addresses delete "$name" --region="$region"; done
  if [[ -n "$rule" ]]; then gc compute firewall-rules delete "$name-web"; fi
  if [[ -n "$network" ]]; then gc compute networks delete "$name"; fi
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

create() {
  local region=${ZONE%-*} network rule address ip code script
  check_name instances "$name"
  check_name networks "$name"
  check_name firewall-rules "$name-web"
  check_name addresses "$name"
  say "Google charges your project for this server, about 30 US dollars a month, until you delete it."
  ask 'Press Enter to install the LMS, or Ctrl+C to stop. ' >/dev/null

  say 'Making the server. This takes a minute.'
  network=$(ours networks "$name" name)
  [[ -n "$network" ]] ||
    gc compute networks create "$name" --subnet-mode=auto --description="$mark" >/dev/null
  rule=$(ours firewall-rules "$name-web" name)
  [[ -n "$rule" ]] ||
    gc compute firewall-rules create "$name-web" --network="$name" --allow=tcp:80,tcp:443,udp:443 \
      --source-ranges=0.0.0.0/0 --target-tags="$name" --description="$mark" >/dev/null
  # An address of its own, so the LMS keeps its name when the server restarts.
  address=$(look addresses "name=$name AND region:$region AND description='$mark'" name)
  [[ -n "$address" ]] ||
    gc compute addresses create "$name" --region="$region" --description="$mark" >/dev/null
  ip=$(gc compute addresses describe "$name" --region="$region" --format='value(address)')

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
  gc compute instances create "$name" --zone="$ZONE" --machine-type="$machine" \
    --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
    --boot-disk-size="${disk}GB" --boot-disk-type=pd-balanced --boot-disk-device-name="$name" \
    --network="$name" --address="$ip" --tags="$name" --labels=app=open-lms --description="$mark" \
    --no-service-account --no-scopes --shielded-secure-boot \
    --metadata="enable-guest-attributes=TRUE,setup-code=$code" \
    --metadata-from-file="startup-script=$script" >/dev/null
  rm -f -- "$script"
}

# The server says how far it is. Ends with the link, or the reason why there is none.
wait_for_it() {
  local said='' last='' code tries=180
  code=$(gc compute instances describe "$name" --zone="$ZONE" --format=json |
    jq -r '.metadata.items[] | select(.key == "setup-code") | .value')
  say 'Installing the LMS. This takes about 5 minutes. You can leave this open and come back.'
  while (( tries-- )); do
    said=$(gc compute instances get-guest-attributes "$name" --zone="$ZONE" --query-path=open-lms/status \
      --format='value(value)' 2>/dev/null || true)
    if [[ "$said" != "$last" ]]; then
      last=$said
      case "$said" in
        'working '*) echo "  ${said#working }" ;;
        'ready '*)
          say 'Your LMS is ready. Open this link to create your admin account:'
          printf '\n  %s/admin#setup=%s\n\n' "${said#ready }" "$code"
          echo 'Keep the link to yourself until you have made the account. It stops working after that.'
          return
          ;;
        'failed '*) fail "${said#failed } To start over, run: bash deploy/google-cloud/install.sh --remove" ;;
      esac
    fi
    sleep 5
  done
  fail "The server is still not ready. Run this again to go on waiting."
}

case "${1:-}" in
  '') ;;
  --remove) remove; exit ;;
  *) fail "Unknown option $1. Use --remove, or nothing." ;;
esac

billing=$(gcloud billing projects describe "$project" --format='value(billingEnabled)' 2>/dev/null || true)
[[ "${billing,,}" != false ]] ||
  fail "The project $project has no billing account yet, and Google needs one for a server. Add it at https://console.cloud.google.com/billing/linkedaccount?project=$project and run this again."
say "Installing into the project $project."
gc services enable compute.googleapis.com
ZONE_FOUND=$(find_server)
if [[ -n "$ZONE_FOUND" ]]; then
  ZONE=$ZONE_FOUND
  echo "The server $name is already there."
else
  choose_zone
  create
fi
wait_for_it
