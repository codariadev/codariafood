$ErrorActionPreference = "SilentlyContinue"
Write-Host "Removendo o inicio automatico e o atalho do CodariaFood."
Write-Host "Seus dados e a pasta do sistema NAO serao apagados."
Stop-ScheduledTask -TaskName "CodariaFood"
Unregister-ScheduledTask -TaskName "CodariaFood" -Confirm:$false
$AreaTrabalho = [System.Environment]::GetFolderPath("Desktop")
Remove-Item (Join-Path $AreaTrabalho "CodariaFood.lnk") -Force
Write-Host "Pronto. Para apagar tudo de vez, exclua a pasta do CodariaFood manualmente."
