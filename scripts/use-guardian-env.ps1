param(
    [string]$Path = (Join-Path $PSScriptRoot "..\apps\guardian\.env")
)

if (-not (Test-Path -LiteralPath $Path)) {
    throw "Missing $Path. Copy apps\guardian\.env.example to apps\guardian\.env first."
}

$script:loaded = 0
Get-Content -LiteralPath $Path | Where-Object {
    $line = $_.Trim()
    $line -and -not $line.StartsWith("#") -and $line.Contains("=")
} | ForEach-Object {
    $line = $_.Trim()
    $separator = $line.IndexOf("=")
    $key = $line.Substring(0, $separator).Trim()
    $value = $line.Substring($separator + 1).Trim()

    if ($value.Length -ge 2) {
        $first = $value[0]
        $last = $value[$value.Length - 1]
        if (($first -eq '"' -and $last -eq '"') -or ($first -eq "'" -and $last -eq "'")) {
            $value = $value.Substring(1, $value.Length - 2)
        }
    }

    if ($key) {
        [Environment]::SetEnvironmentVariable($key, $value, "Process")
        $script:loaded += 1
    }
}

Write-Host "Loaded $($script:loaded) Guardian environment variables from $Path" -ForegroundColor Green
