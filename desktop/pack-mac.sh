#!/bin/bash
# Keep the original ZIP and .app untouched. Release signing is an explicit, separate command.
set -euo pipefail

if [[ $(uname -s) != Darwin ]]; then
  echo 'Run this helper on macOS with Apple codesign.' >&2
  exit 2
fi
if [[ $# != 2 || ( $1 != verify && $1 != developer-copy ) || ! -d "$2/Contents/Frameworks" ]]; then
  echo "Usage: $0 verify|developer-copy '/path/to/Platinum Dict.app'" >&2
  exit 2
fi
bundle=$(cd "$2" && pwd -P)
tooling=$(cd "$(dirname "$0")/pack-tools" && pwd -P)
if [[ $(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$bundle/Contents/Info.plist") != org.platinumdict.desktop ]]; then
  echo 'Expected the Platinum Dict desktop bundle.' >&2
  exit 2
fi

if [[ $1 == developer-copy ]]; then
  identity=${PLATINUM_APPLE_IDENTITY:?Set the Developer ID Application identity}
  if [[ $identity != 'Developer ID Application: '* ]]; then
    echo 'Use a Developer ID Application identity.' >&2
    exit 2
  fi
  if [[ "$(pwd -P)/" == "$bundle/"* ]]; then
    echo 'Change to a working directory outside the source app first.' >&2
    exit 2
  fi
  work=$(mktemp -d "$PWD/platinum-developer.XXXXXXXX")
  /usr/bin/ditto "$bundle" "$work/Platinum Dict.app"
  bundle="$work/Platinum Dict.app"
  echo "New release copy: $bundle"
  framework="$bundle/Contents/Frameworks"
  sign() {
    /usr/bin/codesign --force --options runtime --timestamp --sign "$identity" "$@"
  }
  while IFS= read -r -d '' item; do
    if /usr/bin/file -b "$item" | /usr/bin/grep -q 'Mach-O'; then
      sign "$item"
    fi
  done < <(/usr/bin/find "$framework" -type f -print0)
  while IFS= read -r -d '' nested; do
    if [[ $nested == *.app ]]; then
      sign --entitlements "$tooling/entitlements.plist" "$nested"
    else
      sign "$nested"
    fi
  done < <(/usr/bin/find "$framework" -depth -type d \( -name '*.framework' -o -name '*.app' -o -name '*.xpc' \) -print0)
  sign --entitlements "$tooling/entitlements.plist" "$bundle"
fi

/usr/bin/codesign --verify --deep --strict --verbose=2 "$bundle"
/usr/bin/codesign --display --verbose=2 "$bundle"
