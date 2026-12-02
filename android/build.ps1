param(
    [string]$SdkRoot = $(if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { $env:ANDROID_SDK_ROOT }),
    [string]$JdkRoot = $env:JAVA_HOME
)

$ErrorActionPreference = 'Stop'
if (-not $SdkRoot -or -not $JdkRoot) { throw 'Set ANDROID_HOME and JAVA_HOME before building.' }
$oldJava = $env:JAVA_HOME
$oldAndroid = $env:ANDROID_HOME
$outDir = Join-Path $PSScriptRoot 'build'
$toolsDir = Join-Path $SdkRoot 'build-tools/36.0.0'
$signer = Join-Path $toolsDir 'apksigner.bat'
$align = Join-Path $toolsDir 'zipalign.exe'

try {
    $env:JAVA_HOME = $JdkRoot
    $env:ANDROID_HOME = $SdkRoot
    & (Join-Path $PSScriptRoot 'gradlew.bat') -p $PSScriptRoot assembleRelease --console plain
    if ($LASTEXITCODE) { throw 'Android build failed.' }
    $candidates = @(Get-ChildItem -LiteralPath (Join-Path $outDir 'gradle/outputs/apk/release') -Filter '*-unsigned.apk' -File)
    if ($candidates.Count -ne 1) { throw 'Expected one unsigned Android release APK.' }

    $key = Join-Path $outDir 'jodo-test.keystore'
    if (-not (Test-Path -LiteralPath $key -PathType Leaf)) {
        & (Join-Path $JdkRoot 'bin/keytool.exe') -genkeypair -keystore $key -storepass android -keypass android -alias jodo-test -dname 'CN=JODO Android Test' -keyalg RSA -keysize 2048 -validity 10000
        if ($LASTEXITCODE) { throw 'Could not create the local test signing key.' }
    }
    $signed = Join-Path $outDir ('jodo-' + [guid]::NewGuid().ToString('n') + '.apk')
    & $signer sign --ks $key --ks-pass pass:android --key-pass pass:android --ks-key-alias jodo-test --v4-signing-enabled false --out $signed $candidates[0].FullName
    if ($LASTEXITCODE) { throw 'Signing failed.' }
    & $align -c 4 $signed
    if ($LASTEXITCODE) { throw 'APK alignment check failed.' }
    $cert = & $signer verify --print-certs $signed
    if ($LASTEXITCODE) { throw 'APK signature check failed.' }
    $dal = Get-Content -LiteralPath (Join-Path $PSScriptRoot '../public/.well-known/assetlinks.json') -Raw | ConvertFrom-Json
    $fingerprints = @($dal | Where-Object { $_.target.package_name -eq 'com.jodo.demo' } | ForEach-Object { $_.target.sha256_cert_fingerprints })
    $fingerprint = [regex]::Match(($cert -join "`n"), 'certificate SHA-256 digest: ([a-fA-F0-9]{64})').Groups[1].Value
    if (!$fingerprint -or ($fingerprints -replace ':','') -notcontains $fingerprint) {
        Write-Warning 'This APK uses a different test key from assetlinks.json. It opens in a browser tab until a deployment trusts this signing certificate.'
    }
    $apk = Join-Path $outDir 'JODO.apk'
    Move-Item -LiteralPath $signed -Destination $apk -Force
    Write-Output "Built and verified $apk"
} finally {
    $env:JAVA_HOME = $oldJava
    $env:ANDROID_HOME = $oldAndroid
    if ($signed -and (Test-Path -LiteralPath $signed)) { Remove-Item -LiteralPath $signed }
}
