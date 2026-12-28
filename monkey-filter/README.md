# Monkey face filter for OmeTV (Android, Firefox)

A userscript that draws a cartoon monkey face over your face before OmeTV receives the camera video.

## Install

1. Install Firefox from the Play Store.
2. In Firefox, open the menu, then Extensions, and add **Violentmonkey**.
3. Open Violentmonkey's dashboard, create a new script, replace its contents with `monkey-filter.user.js`, and save.
4. Open https://ome.tv in Firefox and allow camera access.

The button on the left switches between `full`, `partial` and `off`.
`off` sends your normal camera video. The choice is remembered.

## Limits

- Works only on the website in Firefox, not in the OmeTV app.
- Check your own preview shows the monkey before you connect. If you see your bare face while the button says `full`, the script is not running.
- OmeTV may disconnect or ban users whose face is hidden. Check its rules.
