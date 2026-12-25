#!/usr/bin/env bash
# Run only in a clean checkout. Never replace a local dictionary bundle.
set -euo pipefail
pack=desktop/packs/Platinum-Start-8.zip
if [[ -e "$pack" || -L "$pack" || -L desktop/packs ]]; then
  echo 'Expected a clean checkout without a starter ZIP.' >&2
  exit 1
fi
if [[ -z "${PLATINUM_START_URL:-}" ]]; then
  echo '::notice::Building an unsigned preview without bundled dictionaries.'
  echo 'edition=without-starter' >> "$GITHUB_OUTPUT"
  exit 0
fi
if [[ "$PLATINUM_START_URL" != https://* ]]; then
  echo 'PLATINUM_START_URL must be an HTTPS URL.' >&2
  exit 1
fi
tmp=$(mktemp)
trap 'rm -f -- "$tmp"' EXIT
curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error \
  --retry 2 --connect-timeout 20 --max-time 300 --max-filesize 50719736 \
  --output "$tmp" --url "$PLATINUM_START_URL"
# Keep these pins in sync with runtime/starter.cjs and vite.config.ts.
if [[ $(stat -c %s "$tmp") != 50719736 ]]; then
  echo 'Unexpected size of Platinum-Start-8.zip.' >&2
  exit 1
fi
echo "308b9e6624eaea0a3116dd9db215ddd2aed00969e19883912638b611f62ee865  $tmp" | sha256sum --check
mkdir -p desktop/packs
mv "$tmp" "$pack"
echo 'edition=with-starter' >> "$GITHUB_OUTPUT"
