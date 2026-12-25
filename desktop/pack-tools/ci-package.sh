#!/usr/bin/env bash
# Cross-build one target on a fresh x86_64 Linux runner. No system installation.
set -euo pipefail
out=${RUNNER_TEMP:?}/preview
tools=$(mktemp -d "$RUNNER_TEMP/tools.XXXXXX")
starter=desktop/dist/Platinum-Start-8.zip
case "${EDITION:?}" in
  with-starter) cmp desktop/packs/Platinum-Start-8.zip "$starter" ;;
  without-starter) test ! -e "$starter" ;;
  *) exit 1 ;;
esac
mkdir "$out"
args=(--target "${TARGET:?}" --out "$out" --cache "$RUNNER_TEMP/electron-cache")

# Use exactly the tested 7-Zip, NSIS (amd64-unicode) and HFS+ tools from
# Debian 13. Extract the packages as files, without running installer scripts.
extract_tool() {
  local file=$tools/tool.deb
  curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error \
    --retry 2 --connect-timeout 20 --max-time 120 --output "$file" \
    "https://deb.debian.org/debian/pool/$1"
  echo "$2  $file" | sha256sum --check
  dpkg-deb --extract "$file" "$tools"
}
extract_tool 'main/7/7zip/7zip_25.01+dfsg-1~deb13u2_amd64.deb' \
  b2cb210bee3be6a10230b38b8645d71846d19364b157f44fd08e1a54cae1652f
export PATH="$tools/usr/lib/7zip:$tools/usr/bin:$tools/usr/sbin:$PATH"
case "$TARGET" in
  win32-x64)
    extract_tool main/n/nsis/nsis-common_3.11-1_all.deb \
      103a3284c1a5356efa0aba90fdfc391c3cde8e7df8726377cef0f98471584047
    extract_tool main/n/nsis/nsis_3.11-1_amd64.deb \
      e6eb6ffb70f0df09e95dedb2d2cf55ad3c2679f7c2ae357d0c00cc4c83178690
    export NSISDIR="$tools/usr/share/nsis"
    args+=(--installer)
    ;;
  darwin-arm64|darwin-x64)
    extract_tool non-free/h/hfsprogs/hfsprogs_540.1.linux3-6_amd64.deb \
      d4221aa13fa26bf1ec395152a703739ef7b5d091e59c09ef0984b99ace14eddc
    bash desktop/pack-tools/build-dmg-tools.sh "$tools/usr/bin"
    args+=(--dmg)
    ;;
  *) exit 1 ;;
esac

python3 desktop/pack.py "${args[@]}"
python3 desktop/test/packages.py "${args[@]}"
cd "$out"
# Keep the preview designation even if a single binary is downloaded separately.
shopt -s nullglob
packages=(*.zip *.dmg *.exe)
test "${#packages[@]}" = 2
for file in "${packages[@]}"; do
  mv "$file" "${file%.*}-unsigned-$EDITION.${file##*.}"
done
printf 'Unsigned test build\nCommit %s\nTarget %s\nDictionary bundle %s\n' \
  "${GITHUB_SHA:?}" "$TARGET" "$EDITION" > BUILD.txt
sha256sum -- *.zip *.dmg *.exe BUILD.txt > SHA256SUMS
sha256sum --check --strict SHA256SUMS
