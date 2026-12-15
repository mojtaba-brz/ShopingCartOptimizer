# Run once on the publisher's Windows computer. Never commit this key.
param([string]$Keystore = "$env:LOCALAPPDATA\SabadchinPublisher\sabadchin.jks", [string]$Alias = 'sabadchin')
$ErrorActionPreference = 'Stop'
Get-Command keytool, gh -ErrorAction Stop | Out-Null
$repo = 'mojtaba-brz/ShopingCartOptimizer'
$password = Read-Host 'Keystore password (keep it with your private backup)' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($password)
try {
    $env:CARTWISE_SETUP_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    if (!(Test-Path -LiteralPath $Keystore)) {
    if (!(Test-Path -LiteralPath $Keystore -PathType Leaf)) { throw 'Original publisher keystore not found. Restore its private backup before publishing an update.' }
    $certificateInfo = & keytool '-J-Duser.language=en' '-J-Duser.country=US' -list -v -keystore $Keystore -alias $Alias -storepass:env CARTWISE_SETUP_PASSWORD
    if ($LASTEXITCODE -ne 0) { throw 'Existing key/password did not validate; nothing uploaded.' }
    $match = [regex]::Match(($certificateInfo -join [Environment]::NewLine), '(?im)^\s*SHA256:\s*([0-9A-F:]+)\s*$')
    if (!$match.Success) { throw 'Could not read the public SHA-256 certificate fingerprint.' }
    $fingerprint = $match.Groups[1].Value.Replace(':','').ToLowerInvariant()
    if ($fingerprint -notmatch '^[0-9a-f]{64}$') { throw 'Invalid certificate fingerprint.' }
    Write-Host "Public certificate SHA-256: $fingerprint"
    if ((Read-Host 'Compare with the previously distributed APK, then type RESTORE to confirm the original key') -cne 'RESTORE') { throw 'Cancelled; nothing uploaded.' }
    # Send values through stdin, never through command arguments or log output.
    $secrets = @{
        CARTWISE_KEYSTORE_BASE64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($Keystore))
        CARTWISE_KEYSTORE_PASSWORD = $env:CARTWISE_SETUP_PASSWORD
        CARTWISE_KEY_PASSWORD = $env:CARTWISE_SETUP_PASSWORD
        CARTWISE_KEY_ALIAS = $Alias
    }
    foreach ($name in $secrets.Keys) {
        $secrets[$name] | & gh secret set $name --repo $repo
        if ($LASTEXITCODE -ne 0) { throw "Could not configure $name." }
    }
    $fingerprint | & gh variable set SABADCHIN_SIGNING_CERT_SHA256 --repo $repo
    if ($LASTEXITCODE -ne 0) { throw 'Could not configure the expected publisher certificate fingerprint.' }
    Write-Host "Signing secrets and expected certificate fingerprint configured. Keep a separate private backup of $Keystore and its password."
    Write-Host 'Never regenerate this key for an update. Use the same app signing key for Bazaar and Play App Signing.'
} finally {
    Remove-Item Env:CARTWISE_SETUP_PASSWORD -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    if ($secrets) { $secrets.Clear() }
}
