## UltimatiumTube Stable v1.19.1

**Which file:** UltimatiumTube is supported on Tizen 3.0 and newer.
- Tizen 5 or under (3.0, 4.0, 5.0): `UltimatiumTubetizen5.0.wgt`
- Tizen 5.5 or above: `UltimatiumTubetizen5.5.wgt`
- Android TV, Google TV, Fire TV: `UltimatiumTube.apk`

**Tizen 5.0 and under: install this `.wgt` over the old one.** This fix is in the package itself and does not arrive by self-update. Tizen 5.5 and above: nothing to do, the app updates itself the next time it opens (v1.16 or newer). Android: if you are coming from v1.17 or older, uninstall the old app first (the APK has been signed with a new key since v1.18).

### Fixed
- **Sign-in on Tizen 5.0 and older** (#45, #48, #51, #52, #56). From 1.16 the app ran YouTube in the TV's web browser, where these TVs answer "Something went wrong" / "an error happened" once the code is confirmed. The Tizen 5.0 package now runs YouTube inside the engine of Samsung's own YouTube app again, exactly as 1.14 and 1.15 did, with everything new kept (Lyrics included).
- **"Sign in with your remote" is back** on Tizen 5.0 and older, beside "Sign in with your phone".

### Good to know
- The Tizen 5.0 package no longer updates itself: install the new `.wgt` for each version. The Tizen 5.5 package and its self-updates are unchanged.
- On a TV that does not hand the app over to Samsung's YouTube engine, the 5.0 package loads YouTube in the TV's web browser as before.

### Also in v1.19
- **View as: Video, Audio only or Lyrics, for everyone** (#46). A View as button in the player row; Lyrics shows the words line by line as the song plays.
- **No black box behind the video title and time** (#49); the buttons keep theirs.

The `.wgt` files are unsigned: install them with Apps2Samsung, Tizen Homebrew or Tizen Studio, which sign them for your TV.
