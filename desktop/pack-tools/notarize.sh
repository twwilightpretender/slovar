#!/bin/bash
# Only run when authorized to submit this exact release to Apple's notary service.
set -euo pipefail
if [[ $(uname -s) != Darwin || $# != 1 || ! -d "$1/Contents/Frameworks" ]]; then
  echo "Usage on macOS: $0 '/path/to/signed/Platinum Dict.app'" >&2
  exit 2
fi
identity=${PLATINUM_APPLE_IDENTITY:?Set the Developer ID Application identity}
profile=${PLATINUM_NOTARY_PROFILE:?Set the existing notarytool keychain profile name}
tools=$(cd "$(dirname "$0")" && pwd -P)
bundle=$(cd "$1" && pwd -P)
bash "$tools/../pack-mac.sh" verify "$bundle"
if [[ $identity != 'Developer ID Application: '* ]]; then exit 2; fi
if [[ "$(pwd -P)/" == "$bundle/"* ]]; then exit 2; fi
work=$(mktemp -d "$PWD/platinum-notary.XXXXXXXX")
folder="$work/disk"
mkdir "$folder"
/usr/bin/ditto "$bundle" "$folder/Platinum Dict.app"
app="$folder/Platinum Dict.app"
notarize() {
  /usr/bin/xcrun notarytool submit "$1" --keychain-profile "$profile" --wait
  /usr/bin/xcrun stapler staple "$2"
  /usr/bin/xcrun stapler validate "$2"
}
/usr/bin/ditto -c -k --keepParent "$app" "$work/submit.zip"
notarize "$work/submit.zip" "$app"
/usr/sbin/spctl --assess --type execute --verbose=4 "$app"
/usr/bin/ditto -c -k --keepParent "$app" "$work/Platinum Dict.zip"
ln -s /Applications "$folder/Applications"
cp "$tools/finder.dsstore" "$folder/.DS_Store"
image="$work/Platinum Dict.dmg"
/usr/bin/hdiutil create -volname 'Platinum Dict' -srcfolder "$folder" -format UDZO -fs HFS+ "$image"
/usr/bin/codesign --timestamp --sign "$identity" "$image"
/usr/bin/codesign --verify --strict "$image"
notarize "$image" "$image"
/usr/bin/hdiutil verify "$image"
echo "Verified packages in $work"
