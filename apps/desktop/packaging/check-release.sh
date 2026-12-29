#!/bin/bash
# The builder supplies an identity to finish the images. Omit it to check again.
set -euo pipefail
cd "${1:?Expected the release directory}"
name="${2:?Expected the product name}"
identity="${3:-}"

check_app() {
  codesign --verify --deep --strict --verbose=2 "$1"
  xcrun stapler validate "$1"
  spctl --assess --type execute --verbose=4 "$1"
  # Apple calls Intel x86_64.
  lipo "$1/Contents/MacOS/$name" -verify_arch "${2/#x64/x86_64}"
}

sign_image() {
  local dmg="$1" result status id
  local notary=(--key "$APPLE_API_KEY" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER")
  codesign --force --sign "$identity" ${CSC_KEYCHAIN:+--keychain "$CSC_KEYCHAIN"} --timestamp "$dmg"
  result="$(xcrun notarytool submit "$dmg" "${notary[@]}" --wait --timeout 12m --output-format json)"
  status="$(printf '%s' "$result" | /usr/bin/python3 -c 'import json,sys; print(json.load(sys.stdin).get("status",""))')"
  # The tool can exit successfully for a rejected submission.
  if [ "$status" != "Accepted" ]; then
    id="$(printf '%s' "$result" | /usr/bin/python3 -c 'import json,sys; print(json.load(sys.stdin).get("id",""))')"
    echo "Notarization of $dmg returned '$status'" >&2
    [ -n "$id" ] && xcrun notarytool log "$id" "${notary[@]}" || true
    exit 1
  fi
  xcrun stapler staple "$dmg"
}

check_app "mac-arm64/$name.app" arm64
check_app "mac/$name.app" x64
mnt=""
cleanup() {
  if [ -n "$mnt" ]; then
    hdiutil detach -force "$mnt" >/dev/null 2>&1 || true
    rmdir "$mnt" 2>/dev/null || true
  fi
}
trap cleanup EXIT
shopt -s nullglob
for arch in arm64 x64; do
  images=( *-"$arch".dmg )
  [ "${#images[@]}" -eq 1 ] || { echo "Expected one $arch image" >&2; exit 1; }
  dmg="${images[0]}"
  if [ -n "$identity" ]; then
    sign_image "$dmg"
  fi
  codesign --verify --deep --strict --verbose=2 "$dmg"
  xcrun stapler validate "$dmg"
  spctl --assess --type open --context context:primary-signature --verbose=4 "$dmg"
  mnt="$(mktemp -d)"
  hdiutil attach -nobrowse -readonly -mountpoint "$mnt" "$dmg" >/dev/null
  check_app "$mnt/$name.app" "$arch"
  hdiutil detach "$mnt" >/dev/null
  rmdir "$mnt" 2>/dev/null || true
  mnt=""
done
