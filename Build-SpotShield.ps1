param([string]$SourceZip = "$PSScriptRoot\SpotShield-v1.0-source.zip")
$ErrorActionPreference = 'Stop'
$project = 'F:\SpotShield'
$tools = 'F:\SpotShield-tools'
if (-not (Test-Path 'F:\')) { throw 'Drive F: is not available.' }
if (-not (Test-Path "$project\settings.gradle.kts")) {
    if (Test-Path $project) { throw "Existing folder $project is not a recognized Gradle project. Move it aside before extracting." }
    if (-not (Test-Path $SourceZip)) { throw "Source ZIP not found: $SourceZip. Download it beside this script or specify -SourceZip." }
    Expand-Archive -LiteralPath $SourceZip -DestinationPath 'F:\'
}
if (-not (Test-Path "$project\settings.gradle.kts")) { throw 'Project extraction failed.' }
# Use an installed JDK, or Android Studio's bundled JDK.
if (-not $env:JAVA_HOME -or -not (Test-Path "$env:JAVA_HOME\bin\java.exe")) {
    $jbr = "$env:ProgramFiles\Android\Android Studio\jbr"
    if (Test-Path "$jbr\bin\java.exe") { $env:JAVA_HOME = $jbr }
    else {
        $java = Get-Command java.exe -ErrorAction SilentlyContinue
        if ($java) { $env:JAVA_HOME = Split-Path (Split-Path $java.Source -Parent) -Parent }
    }
}
if (-not $env:JAVA_HOME -or -not (Test-Path "$env:JAVA_HOME\bin\java.exe")) { throw 'Install JDK 17 or Android Studio, then rerun.' }
& "$env:JAVA_HOME\bin\java.exe" -version
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
# Locate the Android SDK.
$sdk = @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, "$env:LOCALAPPDATA\Android\Sdk") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $sdk) { throw 'Android SDK not found. Install it through Android Studio SDK Manager, or set ANDROID_HOME to its location.' }
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
if (-not (Test-Path "$sdk\platforms\android-35\android.jar") -or -not (Test-Path "$sdk\build-tools\35.0.0\aapt2.exe")) {
    throw 'Install Android SDK Platform 35 and Build-Tools 35.0.0 in Android Studio > SDK Manager, then rerun.'
}
# Use a fixed Gradle version compatible with the project.
$gradle = "$tools\gradle-8.9\bin\gradle.bat"
if (-not (Test-Path $gradle)) {
    New-Item -ItemType Directory -Force -Path $tools | Out-Null
    $archive = "$tools\gradle-8.9-bin.zip"
    $url = 'https://services.gradle.org/distributions/gradle-8.9-bin.zip'
    Write-Host 'Downloading Gradle 8.9 from the official distribution service...'
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $archive
    $checksum = (Invoke-WebRequest -UseBasicParsing -Uri "$url.sha256").Content
    if ($checksum -is [byte[]]) { $checksum = [Text.Encoding]::UTF8.GetString($checksum) }
    $expected = ([string]$checksum).Trim().Split(' ')[0]
    if ((Get-FileHash $archive -Algorithm SHA256).Hash -ine $expected) { throw 'Gradle checksum verification failed.' }
    Expand-Archive -LiteralPath $archive -DestinationPath $tools -Force
}
$env:GRADLE_USER_HOME = "$tools\cache"
Push-Location $project
try {
    & $gradle --no-daemon ':app:assembleDebug'
    if ($LASTEXITCODE -ne 0) { throw "Gradle build failed (exit $LASTEXITCODE). See the output above." }
    $apk = "$project\app\build\outputs\apk\debug\app-debug.apk"
    if (-not (Test-Path $apk)) { throw 'Build finished but APK was not found.' }
    Copy-Item -LiteralPath $apk -Destination 'F:\SpotShield-debug.apk' -Force
    Write-Host 'BUILD SUCCESSFUL: F:\SpotShield-debug.apk' -ForegroundColor Green
} finally { Pop-Location }
