try {
    $response = Invoke-RestMethod -Uri "http://localhost:8787/rules/latest" -Method Get -ErrorAction Stop
    Write-Output "Server is UP. Response: $($response | ConvertTo-Json -Depth 1)"
} catch {
    Write-Output "Server is DOWN or Error: $_"
}
