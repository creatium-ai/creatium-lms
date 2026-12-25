#!/bin/bash
# Build and check the sign-in add-on: build.sh KEYCLOAK_FOLDER OUTPUT_JAR
# Needs a JDK 21 and nothing else, because everything it uses is in Keycloak itself.
set -euo pipefail
keycloak=$1 output=$2
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -r "$work"' EXIT
libs="$keycloak/lib/lib/main/*:$keycloak/lib/lib/boot/*"
compile=(javac --release 21 -proc:none '-Xlint:all,-classfile,-path' -Werror)
cp -r "$here/resources" "$work/add-on"
"${compile[@]}" -d "$work/add-on" -cp "$libs" "$here"/java/openlms/signin/*.java
"${compile[@]}" -d "$work/tests" -cp "$work/add-on:$libs" "$here"/__tests__/*.java
java -ea -cp "$work/tests:$work/add-on" openlms.signin.AccountRulesTest
java -ea -cp "$work/tests:$work/add-on:$libs" openlms.signin.ByPasswordTest
java -ea -cp "$work/tests:$work/add-on:$libs" openlms.signin.EmailCodeFormTest
java -ea -cp "$work/tests:$work/add-on:$libs" openlms.signin.SignInPassTest "$here/sign-in-pass.properties"
# The same files give the same jar, whenever and wherever it is built.
jar --create --file "$output" --date=2026-01-01T00:00:00Z -C "$work/add-on" .
