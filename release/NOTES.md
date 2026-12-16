## UltimatiumTube Stable v1.19.4

**Which file:** UltimatiumTube is supported on Tizen 3.0 and newer.
- Tizen 5 or under (3.0, 4.0, 5.0): `UltimatiumTubetizen5.0.wgt`
- Tizen 5.5 or above: `UltimatiumTubetizen5.5.wgt`
- Android TV, Google TV, Fire TV: `UltimatiumTube.apk`

**Tizen 5.5 and above:** this version arrives by itself through the app's self-update; installing the `.wgt` also works. **Tizen 5.0 and under:** install the new `.wgt`, as for every version. **Android:** if you are coming from v1.17 or older, uninstall the old app first (the APK has been signed with a new key since v1.18).

### Fixed
- **Lyrics for every song** (#58). *View as > Lyrics* said "No words found for this song" for every song. YouTube's TV app is no longer sent the song's title with the video, so no song was looked up at all. The title and channel are now read from the watch screen, and the words show again, line by line.
- **Sign-in on Tizen 5.0 and under** (#61). The Tizen 5.0 package could open YouTube in the TV's web browser as well as in Samsung's own YouTube engine. Signing in fails in the browser on those TVs, as it did in 1.18. The package now starts exactly as 1.14 did, and never opens the browser version.
  - If you installed the 1.19.0 Tizen 5.0 package, install this one: 1.19.0 used the browser route.

### Also in v1.19
- **Hearted comments** (1.19.3): comments the channel gave a heart show "❤ by @channel" beside their time.
- **A steadier start** (1.19.2): far fewer "service did not start" notices.
- **Sign in with your remote is back on Tizen 5.0 and older** (1.19.1).
- **View as: Video, Audio only or Lyrics, for everyone** (#46).
- **No black box behind the video title and time** (#49).

The `.wgt` files are unsigned: install them with Apps2Samsung, Tizen Homebrew or Tizen Studio, which sign them for your TV.
