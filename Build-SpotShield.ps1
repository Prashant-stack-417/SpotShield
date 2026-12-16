param(
    [switch]$SkipTests,
    [switch]$SkipBundle
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $MyInvocation.MyCommand.Path
$tools = 'F:\SpotShield-tools'

if (-not (Test-Path "$project\settings.gradle.kts")) {
    throw "SpotShield Gradle project not found at $project."
}

# Locate JDK 17 (local F:\SpotShield-tools\jdk-17, JAVA_HOME, Android Studio JBR, or PATH).
$jdkCandidates = @(
    "$tools\jdk-17",
    $env:JAVA_HOME,
    "$env:ProgramFiles\Android\Android Studio\jbr"
) | Where-Object { $_ -and (Test-Path "$_\bin\java.exe") }

if ($jdkCandidates.Count -gt 0) {
    $env:JAVA_HOME = $jdkCandidates | Select-Object -First 1
} else {
    $javaCmd = Get-Command java.exe -ErrorAction SilentlyContinue
    if ($javaCmd) {
        $env:JAVA_HOME = Split-Path (Split-Path $javaCmd.Source -Parent) -Parent
    }
}

if (-not $env:JAVA_HOME -or -not (Test-Path "$env:JAVA_HOME\bin\java.exe")) {
    throw "Install JDK 17 (for example at $tools\jdk-17) or Android Studio, then rerun."
}
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
Write-Host "Using JDK: $env:JAVA_HOME"
& "$env:JAVA_HOME\bin\java.exe" -version

# Locate Android SDK (F:\SpotShield-tools\android-sdk, ANDROID_HOME, ANDROID_SDK_ROOT, LocalAppData).
$sdkCandidates = @(
    "$tools\android-sdk",
    $env:ANDROID_HOME,
    $env:ANDROID_SDK_ROOT,
    "$env:LOCALAPPDATA\Android\Sdk"
) | Where-Object { $_ -and (Test-Path $_) }

$sdk = $sdkCandidates | Select-Object -First 1
if (-not $sdk) {
    throw "Android SDK not found. Install SDK Platform 35 + Build-Tools 36.0.0 at $tools\android-sdk or set ANDROID_HOME."
}
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
if (-not (Test-Path "$sdk\platforms\android-35\android.jar") -or -not (Test-Path "$sdk\build-tools\36.0.0\aapt2.exe")) {
    throw "Install Android SDK Platform 35 and Build-Tools 36.0.0 in $sdk, then rerun."
}
Write-Host "Using Android SDK: $sdk"

# Locate or bootstrap Gradle 9.9.4.
$gradle = "$tools\gradle-9.9.4\bin\gradle.bat"
if (-not (Test-Path $gradle)) {
    $pathGradle = Get-Command gradle.bat -ErrorAction SilentlyContinue
    if ($pathGradle) {
        $gradle = $pathGradle.Source
    } else {
        New-Item -ItemType Directory -Force -Path $tools | Out-Null
        $archive = "$tools\gradle-9.9.4-bin.zip"
        $url = 'https://services.gradle.org/distributions/gradle-9.9.4-bin.zip'
        Write-Host 'Downloading Gradle 9.9.4 from the official distribution service...'
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $archive
        $checksum = (Invoke-WebRequest -UseBasicParsing -Uri "$url.sha256").Content
        if ($checksum -is [byte[]]) { $checksum = [Text.Encoding]::UTF8.GetString($checksum) }
        $expected = ([string]$checksum).Trim().Split(' ')[0]
        if ((Get-FileHash $archive -Algorithm SHA256).Hash -ine $expected) {
            throw 'Gradle checksum verification failed.'
        }
        Expand-Archive -LiteralPath $archive -DestinationPath $tools -Force
    }
}

if (Test-Path "$tools\cache") {
    $env:GRADLE_USER_HOME = "$tools\cache"
}

Push-Location $project
try {
    if (-not $SkipBundle) {
        $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
        if ($nodeCmd) {
            Write-Host 'Bundling JavaScript extension runtime and dashboard assets...'
            & $nodeCmd.Source "$project\scripts\build-bundle.mjs"
            if ($LASTEXITCODE -ne 0) { throw "Asset bundling failed (exit $LASTEXITCODE)." }
        } elseif (-not (Test-Path "$project\app\src\main\assets\spotshield-player.js")) {
            throw 'Node.js is required to generate app/src/main/assets/spotshield-player.js.'
        }
    }

    $tasks = if ($SkipTests) {
        @(':app:assembleDebug')
    } else {
        @(':core:test', ':modules:test', ':app:testDebugUnitTest', ':app:lintDebug', ':app:assembleDebug')
    }

    Write-Host "Running Gradle tasks: $($tasks -join ' ')"
    & $gradle --no-daemon @tasks
    if ($LASTEXITCODE -ne 0) {
        throw "Gradle build failed (exit $LASTEXITCODE)."
    }

    if (-not $SkipTests) {
        $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
        if ($nodeCmd) {
            Write-Host 'Running JavaScript tests and static security scan...'
            & $nodeCmd.Source --test "$project\tests\js\core-and-package.test.mjs" "$project\tests\js\playback-and-compat.test.mjs"
            if ($LASTEXITCODE -ne 0) { throw "JavaScript tests failed (exit $LASTEXITCODE)." }
            & $nodeCmd.Source "$project\scripts\security-scan.mjs"
            if ($LASTEXITCODE -ne 0) { throw "Security scan failed (exit $LASTEXITCODE)." }
        }
    }

    $apk = "$project\app\build\outputs\apk\debug\app-debug.apk"
    if (-not (Test-Path $apk)) { throw "Build finished but APK was not found at $apk." }

    $releaseDir = "$project\release"
    New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
    $outApk = "$releaseDir\SpotShield-Web-debug.apk"
    Copy-Item -LiteralPath $apk -Destination $outApk -Force
    Write-Host "BUILD SUCCESSFUL: $outApk" -ForegroundColor Green
} finally {
    Pop-Location
}
