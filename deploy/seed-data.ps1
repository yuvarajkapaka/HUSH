<#
  One time: copies this laptop's Hush data (accounts, likes, playlists, history) and its sign-in secret
  into your private Hugging Face backup, so the Space starts with everything instead of empty.

    powershell -ExecutionPolicy Bypass -File deploy\seed-data.ps1

  Run it BEFORE the Space's first start (or restart the Space afterwards: Settings > Factory reboot).
  It asks for your Hugging Face Write token; the token is only used by this run and is not saved.
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$db = Join-Path $root 'server\hush.db'
$secretFile = Join-Path $root 'server\.session-secret'
$script = Join-Path $root 'server\py\cloud_backup.py'
if (-not (Test-Path $db)) { throw "No database at $db" }

$secure = Read-Host 'Hugging Face Write token' -AsSecureString
$token = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
if (-not $token) { throw 'No token given.' }

$snap = Join-Path ([IO.Path]::GetTempPath()) ('hush-seed-' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.db')
try {
  $env:HF_TOKEN = $token
  # A consistent copy (includes anything still in the write-ahead log), even if Hush is running.
  python -c "import sqlite3,sys; s=sqlite3.connect(sys.argv[1]); d=sqlite3.connect(sys.argv[2]); s.backup(d); d.close(); s.close()" $db $snap
  if ($LASTEXITCODE -ne 0) { throw 'Could not copy the database.' }
  python $script upload $snap hush.db
  if ($LASTEXITCODE -ne 0) { throw 'Upload failed (see above).' }
  if (Test-Path $secretFile) {
    python $script upload $secretFile session-secret
    if ($LASTEXITCODE -ne 0) { throw 'Upload of the sign-in secret failed (see above).' }
  }
  Write-Host 'Done: your data is in the private backup. The Space loads it when it starts.'
}
finally {
  Remove-Item Env:HF_TOKEN -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $snap -Force -ErrorAction SilentlyContinue
}
