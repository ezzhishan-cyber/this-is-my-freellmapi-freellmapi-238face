param(
  [string]$Url = $env:FREELLMAPI_URL,
  [string]$ApiKey = $env:FREELLMAPI_API_KEY,
  [string]$Model = "auto",
  [int]$ContextWindow = 1048576,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"

# Load .env if present
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$EnvFile = Join-Path $RepoRoot ".env"
if (Test-Path $EnvFile) {
  Get-Content $EnvFile | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]+)=(.*)$') {
      $k = $matches[1].Trim()
      $v = $matches[2].Trim().Trim('"').Trim("'")
      if (-not $Url -and $k -eq "FREELLMAPI_URL") { $Url = $v }
      if (-not $ApiKey -and $k -eq "FREELLMAPI_API_KEY") { $ApiKey = $v }
    }
  }
}

if (-not $Url) {
  try {
    Invoke-WebRequest -Uri "http://localhost:3001/v1/models" -TimeoutSec 2 -UseBasicParsing | Out-Null
    $Url = "http://localhost:3001"
  } catch {
    try {
      Invoke-WebRequest -Uri "http://127.0.0.1:31415/v1/models" -TimeoutSec 2 -UseBasicParsing | Out-Null
      $Url = "http://127.0.0.1:31415"
    } catch {
      $Url = "http://localhost:3001"
    }
  }
}

$Url = $Url.TrimEnd("/") -replace '/v1$', ''

if (-not $ApiKey -or $ApiKey -eq "freellmapi-your-unified-key") {
  $ApiKey = Read-Host "Enter your FreeLLMAPI unified key (freellmapi-...)"
}

if (-not $ApiKey) {
  throw "ApiKey is required."
}

$ClaudeDir = Join-Path $HOME ".claude"
$SettingsPath = Join-Path $ClaudeDir "settings.json"

$Settings = @{}
if (Test-Path $SettingsPath) {
  try {
    $Parsed = Get-Content $SettingsPath -Raw | ConvertFrom-Json
    if ($Parsed) {
      $Parsed.PSObject.Properties | ForEach-Object { $Settings[$_.Name] = $_.Value }
    }
  } catch {}
}

$EnvMap = @{}
if ($Settings.ContainsKey("env") -and $Settings["env"]) {
  $Settings["env"].PSObject.Properties | ForEach-Object { $EnvMap[$_.Name] = $_.Value }
}

$EnvMap["ANTHROPIC_BASE_URL"] = $Url
$EnvMap["ANTHROPIC_AUTH_TOKEN"] = $ApiKey
$EnvMap["ANTHROPIC_MODEL"] = $Model
$EnvMap["ANTHROPIC_DEFAULT_OPUS_MODEL"] = $Model
$EnvMap["ANTHROPIC_DEFAULT_SONNET_MODEL"] = $Model
$EnvMap["ANTHROPIC_DEFAULT_HAIKU_MODEL"] = $Model
$EnvMap["CLAUDE_CODE_AUTO_COMPACT_WINDOW"] = "$ContextWindow"
$EnvMap["CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY"] = "1"
$EnvMap["CLAUDE_CODE_AUTO_MODE_SERVER"] = "0"
$EnvMap.Remove("ANTHROPIC_API_KEY")

$Settings["env"] = $EnvMap
$JsonOut = $Settings | ConvertTo-Json -Depth 10

if ($DryRun) {
  Write-Host "Dry run — would write ${SettingsPath}:"
  Write-Host $JsonOut
  exit 0
}

if (-not (Test-Path $ClaudeDir)) {
  New-Item -ItemType Directory -Path $ClaudeDir | Out-Null
}
Set-Content -Path $SettingsPath -Value $JsonOut -Encoding UTF8
Write-Host "Updated $SettingsPath for FreeLLMAPI ($Url)."

try {
  $Resp = Invoke-WebRequest -Uri "$Url/v1/models" -Headers @{ "x-api-key" = $ApiKey; "anthropic-version" = "2023-06-01" } -TimeoutSec 4 -UseBasicParsing
  Write-Host "Verified: FreeLLMAPI gateway responded HTTP $($Resp.StatusCode) on $Url/v1/models."
} catch {
  Write-Warning "Could not reach $Url/v1/models yet. Make sure FreeLLMAPI is running before launching 'claude'."
}

Write-Host "`nRun in PowerShell:"
Write-Host "  Remove-Item Env:ANTHROPIC_API_KEY -ErrorAction SilentlyContinue; claude"
