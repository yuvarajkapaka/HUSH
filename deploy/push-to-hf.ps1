<#
  Sends Hush to your Hugging Face Space, which then builds and starts it.

    powershell -ExecutionPolicy Bypass -File deploy\push-to-hf.ps1 -Space your-username/hush

  It copies your working copy (what Git would track: no .env, database, keystore or cache), swaps in
  the Space README (Hugging Face reads its settings from it), and force-pushes to the Space.
  Git asks you to sign in: username = your Hugging Face username, password = a Write access token.
#>
param(
  [Parameter(Mandatory = $true)][string]$Space
)
$ErrorActionPreference = 'Stop'
if ($Space -notmatch '^[A-Za-z0-9][A-Za-z0-9_.-]*/[A-Za-z0-9][A-Za-z0-9_.-]*$') {
  throw 'Give the Space as username/space-name, for example: -Space yuvaraj/hush'
}

$root = Split-Path $PSScriptRoot -Parent
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("hush-space-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $tmp | Out-Null

try {
  Push-Location $root
  # Tracked and new files, minus anything .gitignore hides; the Android project isn't needed on the server.
  $files = git ls-files --cached --others --exclude-standard | Where-Object { $_ -notmatch '^(android/|Hush\.apk$)' }
  foreach ($f in $files) {
    if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { continue } # deleted but not yet committed
    $dest = Join-Path $tmp $f
    New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
    Copy-Item -LiteralPath $f -Destination $dest
  }
  Pop-Location

  Copy-Item (Join-Path $root 'deploy\space-README.md') (Join-Path $tmp 'README.md') -Force

  Push-Location $tmp
  git init -q -b main
  # Hugging Face only accepts images through Git LFS.
  git lfs install --local | Out-Null
  git lfs track '*.png' '*.jpg' '*.ico' '*.webp' | Out-Null
  git add -A
  git -c user.name='Hush deploy' -c user.email='deploy@hush.invalid' commit -q -m 'Deploy Hush'
  Write-Host "Pushing $($files.Count) files to https://huggingface.co/spaces/$Space ..."
  git push --force "https://huggingface.co/spaces/$Space" main
  if ($LASTEXITCODE -ne 0) { throw 'Push failed (see above).' }
  Pop-Location

  Write-Host ''
  Write-Host "Done. Hugging Face is building it now (a few minutes the first time):"
  Write-Host "  https://huggingface.co/spaces/$Space"
  Write-Host "The invite code is printed in the Space's Logs tab after each start."
}
finally {
  if ((Get-Location).Path -eq $tmp) { Pop-Location }
  Remove-Item -Recurse -Force -LiteralPath $tmp -ErrorAction SilentlyContinue
}
