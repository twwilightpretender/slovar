#!/usr/bin/env bash
# Build the two user-space image tools without privilege or kernel HFS support.
set -euo pipefail
out=${1:?Specify a directory for the two binaries}
mkdir -p "$out"
out=$(cd "$out" && pwd -P)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
rev=7ac55ec64c96f7800d9818ce64c79670e7f02b67
curl --proto '=https' --proto-redir '=https' -fLsS --retry 2 \
  "https://codeload.github.com/planetbeing/libdmg-hfsplus/tar.gz/$rev" -o source.tgz
echo '56fbdc48ec110966342f0ecddd6f8f89202f4143ed2a3336e42bbf88f940850c  source.tgz' | sha256sum --check
tar -xzf source.tgz
cd "libdmg-hfsplus-$rev"
gcc -fcommon -O2 -Iincludes -c common/abstractfile.c \
  hfs/{btree,catalog,extents,xattr,fastunicodecompare,flatfile,hfslib,rawfile,utility,volume,hfscompress}.c \
  dmg/{adc,base64,checksum,dmgfile,dmglib,filevault,io,partition,resources,udif}.c
gcc -fcommon -O2 -Iincludes -o "$out/hfsplus" *.o hfs/hfs.c -lz
gcc -fcommon -O2 -Iincludes -o "$out/dmg" *.o dmg/dmg.c -lz
