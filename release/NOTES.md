## UltimatiumTube Stable v1.19.0

**Which file:** UltimatiumTube is supported on Tizen 3.0 and newer.
- Tizen 5 or under (3.0, 4.0, 5.0): `UltimatiumTubetizen5.0.wgt`
- Tizen 5.5 or above: `UltimatiumTubetizen5.5.wgt`
- Android TV, Google TV, Fire TV: `UltimatiumTube.apk`

**Reinstall if you could not sign in.** The sign-in fix is in the app itself, not in the part that updates on its own: on Tizen 5.0 and older, install this `.wgt` over the old one. Everything else arrives by itself the next time the app opens if you have v1.16 or newer. Android: if you are coming from v1.17 or older, uninstall the old app first (the APK has been signed with a new key since v1.18).

### Fixed
- **Sign-in on Tizen 5.0 and older** (#45, #48, #51, #52). After confirming the code on your phone or in a browser, the TV showed "Something went wrong" instead of signing in. It now opens YouTube signed in.
- **No black box behind the video title** (#49). The title, the line under it and the time stand on the picture again, with a soft shadow so they stay readable; the buttons keep their background. It can be switched off under Settings > UltimatiumTube > Overlays and prompts.

### New
- **View as: Video, Audio only or Lyrics, for everyone** (#46). A **View as** button in the player's row, like the one YouTube keeps for Premium. *Audio only* shows the song's art and name over the video; *Lyrics* shows the words line by line as the song plays, to sing along. Lyrics come from [LRCLIB](https://lrclib.net), or YouTube Music when LRCLIB has none, and work best with music uploads ("Artist - Song" titles and "Topic" channels). The button can be turned off under Player controls.

### Also in v1.18
- Three modes: **UltimatiumTube** (the YouTube app as Samsung's own app gets it), **SmartTube UI** and **YT Dummy**.
- Playback looks as in YouTube's own TV app; ads cut into the video are muted, sped up and skipped.

The `.wgt` files are unsigned: install them with Apps2Samsung, Tizen Homebrew or Tizen Studio, which sign them for your TV.
