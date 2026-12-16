# Records docs/demo.gif. Run from the repository root: vhs docs/demo/demo.tape
# Audits a local demo page (docs/demo/demo-shop.html), never a real site.
Output docs/demo.gif

Set Shell "bash"
Set FontSize 16
Set Width 1100
Set Height 420
Set Padding 20
Set TypingSpeed 40ms
Set PlaybackSpeed 2

Hide
Type "python3 -m http.server 4173 --bind 127.0.0.1 --directory docs/demo >/dev/null 2>&1 & sleep 1; clear"
Enter
Sleep 1.5s
Show

Type "npx consent-check http://127.0.0.1:4173/demo-shop.html --out /tmp/consent-check-demo"
Sleep 500ms
Enter
Wait+Screen@60s /Verdict/
Sleep 4s

Hide
Type "kill %1"
Enter
