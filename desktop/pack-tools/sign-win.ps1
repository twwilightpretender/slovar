# The certificate comes from the current user's Windows certificate store.
# This helper is called only with pack.py --sign-windows on a Windows build machine.
param([Parameter(Mandatory=$true)][string]$Path)
$ErrorActionPreference = 'Stop'
$thumbprint = $env:PLATINUM_WINDOWS_CERT
if ($thumbprint -notmatch '^[A-Fa-f0-9]{40}$') { throw 'Set PLATINUM_WINDOWS_CERT to the certificate thumbprint.' }
$certificate = Get-Item -LiteralPath "Cert:\CurrentUser\My\$thumbprint"
if (-not $certificate.HasPrivateKey) { throw 'Certificate key provider is unavailable.' }
$timestamp = $env:PLATINUM_TIMESTAMP_URL
if ($timestamp -notmatch '^https://') { throw 'Provide an HTTPS RFC 3161 timestamp service URL.' }
$file = (Resolve-Path -LiteralPath $Path).ProviderPath
& signtool.exe sign /sha1 $thumbprint /fd SHA256 /tr $timestamp /td SHA256 /v $file
if ($LASTEXITCODE -ne 0) { throw 'Authenticode signing failed.' }
& signtool.exe verify /pa /tw /v $file
if ($LASTEXITCODE -ne 0) { throw 'Authenticode verification failed.' }
