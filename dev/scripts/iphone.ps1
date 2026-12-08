# Ouvre l'appli dans un iPhone sur le bureau (fenêtre Chrome à part, cadre dev/iphone.html).
# Lance d'abord le serveur local : python -m http.server 3010 (dans le dossier cap).
$chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$profil = Join-Path $env:LOCALAPPDATA "Cap\chrome-iphone"
$ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
Start-Process $chrome -ArgumentList "--app=http://localhost:3010/dev/iphone.html", "--user-data-dir=`"$profil`"", "--window-size=460,900", "--user-agent=`"$ua`"", "--no-first-run", "--no-default-browser-check"
