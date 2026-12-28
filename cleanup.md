REMOVER O CODARIAFOOD DO NOTEBOOK POR COMPLETO

1. Abra o PowerShell como administrador:
   menu Iniciar, digite PowerShell, clique com o botão direito e escolha
   "Executar como administrador".

2. Cole os comandos abaixo, um bloco por vez, apertando Enter:

schtasks /End /TN "CodariaFood" 2>$null
schtasks /Delete /TN "CodariaFood" /F 2>$null
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'codariafood|iniciar\.mjs|server\.js' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }

3. Confira que a porta 3100 ficou livre:

Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue

Se não aparecer nada, o servidor morreu.

4. Apague as pastas do sistema. Ajuste o caminho se a sua instalação
   estiver em outro lugar:

Remove-Item -Recurse -Force "$env:USERPROFILE\Documents\CodariaFood" -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force "$env:USERPROFILE\Downloads\codariafood-novo" -ErrorAction SilentlyContinue
Remove-Item -Force "$env:USERPROFILE\Desktop\CodariaFood.lnk" -ErrorAction SilentlyContinue
Remove-Item -Force "$env:PUBLIC\Desktop\CodariaFood.lnk" -ErrorAction SilentlyContinue

5. Se alguma pasta ainda não apagar por permissão, reinicie o notebook
   e repita o passo 4 antes de abrir qualquer coisa do Food.

6. Instale a versão nova do zero:
   extraia o zip completo em pasta nova, rode instalar-windows.bat
   como administrador e abra pelo atalho.
