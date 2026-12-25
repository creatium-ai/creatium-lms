#!/bin/bash
# Prints the template that goes to the public S3 address, with the commit of this checkout in it, so
# that a server always installs the files the template was tested with:
#
#   bash deploy/aws/pin.sh >open-lms.yaml
#
# Run it on main, after the merge: servers download the files of that commit from GitHub.
set -euo pipefail
cd "$(dirname "$0")/../.."
fail() { echo "ERROR: $*" >&2; exit 1; }

commit=$(git rev-parse HEAD)
[[ -z "$(git status --porcelain -- deploy)" ]] || fail 'deploy/ has changes that are not in a commit.'
[[ -n "$(git branch -r --contains "$commit" --list origin/main)" ]] || fail "$commit is not on main at GitHub yet."
sed "s/^      Commit: 'main'\$/      Commit: '$commit'/" deploy/aws/template.yaml
