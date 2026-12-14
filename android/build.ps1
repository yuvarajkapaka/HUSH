# Rebuilds Hush.apk (repo root). Uses the toolchain in D:\android-build: JDK 21, Android SDK, Gradle 8.10.2.
# Bump versionCode in app/build.gradle before sharing an update, or phones won't install it over the old one.
param([string]$HushHost)
$ErrorActionPreference = 'Stop'
$tools = 'D:\android-build'
$env:JAVA_HOME = (Get-ChildItem "$tools\jdk" -Directory | Select-Object -First 1).FullName
$env:ANDROID_HOME = "$tools\sdk"
$env:GRADLE_USER_HOME = "$tools\gradle-home"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
Set-Location $PSScriptRoot
if ($HushHost) {
  # Kept in local.properties (gitignored) so your address never lands in git.
  $lines = @(Get-Content local.properties -ErrorAction SilentlyContinue | Where-Object { $_ -notmatch '^hush\.host=' })
  $lines += "hush.host=$HushHost"
  $lines | Set-Content local.properties -Encoding ascii
}
& "$tools\gradle\gradle-8.10.2\bin\gradle.bat" assembleRelease --no-daemon --console=plain -q
Copy-Item app\build\outputs\apk\release\app-release.apk ..\Hush.apk -Force
Write-Host "Built $(Resolve-Path ..\Hush.apk)"
