#!/bin/bash
# Prints the template that goes to the public S3 address, with the commit of this checkout in it, so
# that a server always installs the files and the images the template was tested with:
#
#   bash deploy/aws/pin.sh >open-lms.yaml
#
# Run it on main, after the merge and once 'Publish images to GHCR' is done for that commit: servers
# download its files from GitHub and its images from GHCR.
set -euo pipefail
cd "$(dirname "$0")/../.."
fail() { echo "ERROR: $*" >&2; exit 1; }

commit=$(git rev-parse HEAD)
[[ -z "$(git status --porcelain -- deploy)" ]] || fail 'deploy/ has changes that are not in a commit.'
[[ -n "$(git branch -r --contains "$commit" --list origin/main)" ]] || fail "$commit is not on main at GitHub yet."

# Not every commit on main has its images: a publish run can fail or be cancelled.
types='application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json'
types+=', application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.docker.distribution.manifest.v2+json'
names=$(sed -n 's/.*{OPEN_LMS_IMAGES:-ghcr\.io\/\(.*\)}\(-[a-z]*\):.*/\1\2/p' deploy/one-click/docker-compose.yml)
[[ -n "$names" ]] || fail 'Found no images in deploy/one-click/docker-compose.yml.'
for name in $names; do
  token=$(curl -fsS -m 30 "https://ghcr.io/token?scope=repository:$name:pull" | sed 's/.*"token":"\([^"]*\)".*/\1/') ||
    fail 'Could not ask the registry for the images.'
  curl -fsS -m 30 -o /dev/null -H "Authorization: Bearer $token" -H "Accept: $types" "https://ghcr.io/v2/$name/manifests/$commit" ||
    fail "There is no ${name##*/} image for $commit. Wait for 'Publish images to GHCR', or take another commit of main."
done

pinned=$(sed "s/^      Commit: 'main'\$/      Commit: '$commit'/" deploy/aws/template.yaml)
grep -qxF "      Commit: '$commit'" <<<"$pinned" || fail 'The commit did not get into the template.'
printf '%s\n' "$pinned"
