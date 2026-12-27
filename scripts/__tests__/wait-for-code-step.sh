#!/usr/bin/env bash
# wait-for-code-step.sh 'turned on'|'turned off' CONTAINER: Keycloak answers before its start script
# is done with the authenticator step, so a test that needs the step waits until the log says so.
set -euo pipefail
for _ in {1..90}; do
  if docker logs "$2" 2>&1 | grep -F "LMS authenticator step $1." >/dev/null; then exit; fi
  sleep 2
done
echo "Keycloak never said: LMS authenticator step $1." >&2
exit 1
