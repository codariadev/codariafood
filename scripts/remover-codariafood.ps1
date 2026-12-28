schtasks /End /TN "CodariaFood" 2>$null
schtasks /Delete /TN "CodariaFood" /F 2>$null
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'codariafood|iniciar\.mjs|server\.js' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 2
$restou = Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue
if ($restou) { Write-Host "Porta 3100 ainda ocupada" } else { Write-Host "Porta 3100 livre" }
Remove-Item -Recurse -Force "$env:USERPROFILE\Documents\CodariaFood" -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force "$env:USERPROFILE\Downloads\codariafood-novo" -ErrorAction SilentlyContinue
Remove-Item -Force "$env:USERPROFILE\Desktop\CodariaFood.lnk" -ErrorAction SilentlyContinue
Remove-Item -Force "$env:PUBLIC\Desktop\CodariaFood.lnk" -ErrorAction SilentlyContinue
Write-Host "Remocao concluida. Se alguma pasta restou, reinicie e rode de novo."
Pause
