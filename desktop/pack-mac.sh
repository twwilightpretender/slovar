#!/bin/bash
# macOS only. Never change the input bundle or request signing identities.
set -euo pipefail

if [[ $(uname -s) != Darwin ]]; then
  echo 'Run this helper on macOS with Apple codesign.' >&2
  exit 2
fi
if [[ $# != 2 || ( $1 != verify && $1 != adhoc-copy ) || ! -d "$2/Contents/Frameworks" ]]; then
  echo "Usage: $0 verify|adhoc-copy '/path/to/Platinum Dict.app'" >&2
  exit 2
fi
bundle=$(cd "$2" && pwd -P)
if [[ $(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$bundle/Contents/Info.plist") != org.platinumdict.desktop ]]; then
  echo 'Expected the Platinum Dict desktop bundle.' >&2
  exit 2
fi

if [[ $1 == adhoc-copy ]]; then
  # Only for a locally built, trusted test copy. Sign nested code from the inside out.
  if [[ "$(pwd -P)/" == "$bundle/"* ]]; then
    echo 'Change to a working directory outside the source app first.' >&2
    exit 2
  fi
  work=$(mktemp -d "$PWD/platinum-adhoc.XXXXXXXX")
  /usr/bin/ditto "$bundle" "$work/Platinum Dict.app"
  bundle="$work/Platinum Dict.app"
  echo "Local test copy: $bundle"
  framework="$bundle/Contents/Frameworks"
  while IFS= read -r -d '' item; do
    if /usr/bin/file -b "$item" | /usr/bin/grep -q 'Mach-O'; then
      /usr/bin/codesign --force --sign - --timestamp=none "$item"
    fi
  done < <(/usr/bin/find "$framework" -type f -print0)
  while IFS= read -r -d '' nested; do
    /usr/bin/codesign --force --sign - --timestamp=none "$nested"
  done < <(/usr/bin/find "$framework" -depth -type d \( -name '*.framework' -o -name '*.app' -o -name '*.xpc' \) -print0)
  /usr/bin/codesign --force --sign - --timestamp=none "$bundle"
fi

/usr/bin/codesign --verify --deep --strict --verbose=2 "$bundle"
/usr/bin/codesign --display --verbose=2 "$bundle"
