# Capital Boss — Launch Android Emulator (Player 2 Staging)
# Usage (PowerShell):
#   .\scripts\launch-emulator-player2.ps1
#   .\scripts\launch-emulator-player2.ps1 -InstallApk "\\wsl.localhost\Ubuntu-24.04\home\huguitto\capital-boss-research\phase-2.3.4\artifacts\capital-boss-staging-multiplayer-2.3.4-x86_64.apk"

param(
  [string]$AvdName = "CapitalBoss_Staging_Player2",
  [string]$InstallApk = "",
  [string]$PackageName = "com.capitalboss.app.dev"
)

$ErrorActionPreference = "Stop"
$SdkRoot = "$env:LOCALAPPDATA\Android\Sdk"
$Emulator = Join-Path $SdkRoot "emulator\emulator.exe"
$Adb = Join-Path $SdkRoot "platform-tools\adb.exe"

if (-not (Test-Path $Emulator)) {
  throw "Android Emulator not found at $Emulator."
}
if (-not (Test-Path $Adb)) {
  throw "ADB not found at $Adb."
}

Write-Host "Checking emulator acceleration..." -ForegroundColor Cyan
& $Emulator -accel-check

$Existing = & $Adb devices | Select-String "emulator-" | Select-Object -First 1
if (-not $Existing) {
  Write-Host "Starting AVD '$AvdName' (preserving emulator data)..." -ForegroundColor Green
  Start-Process -FilePath $Emulator -ArgumentList @("-avd", $AvdName, "-netdelay", "none", "-netspeed", "full")
} else {
  Write-Host "Emulator already running: $Existing" -ForegroundColor Yellow
}

Write-Host "Waiting for Android boot completion..." -ForegroundColor Cyan
& $Adb wait-for-device
$Booted = ""
for ($i = 0; $i -lt 90; $i++) {
  $PrevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $BootOut = & $Adb shell getprop sys.boot_completed 2>$null
  $ErrorActionPreference = $PrevEap
  $Booted = ($BootOut | Out-String).Trim()
  if ($Booted -eq "1") { break }
  Start-Sleep -Seconds 2
}
if ($Booted -ne "1") {
  throw "Emulator did not finish booting within 180 seconds."
}

if ($InstallApk) {
  if (-not (Test-Path $InstallApk)) {
    throw "APK not found at $InstallApk"
  }
  Write-Host "Installing APK: $InstallApk" -ForegroundColor Green
  & $Adb install -r $InstallApk
}

Write-Host "Launching $PackageName..." -ForegroundColor Green
& $Adb shell monkey -p $PackageName -c android.intent.category.LAUNCHER 1 | Out-Null
Write-Host "Ready! Connected devices:" -ForegroundColor Green
& $Adb devices -l
