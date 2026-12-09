## UltimatiumTube Stable v1.19.3

**Which file:** UltimatiumTube is supported on Tizen 3.0 and newer.
- Tizen 5 or under (3.0, 4.0, 5.0): `UltimatiumTubetizen5.0.wgt`
- Tizen 5.5 or above: `UltimatiumTubetizen5.5.wgt`
- Android TV, Google TV, Fire TV: `UltimatiumTube.apk`

**Tizen 5.5 and above:** this version arrives by itself through the app's self-update; installing the `.wgt` also works. **Tizen 5.0 and under:** install the new `.wgt`, as for every version. **Android:** if you are coming from v1.17 or older, uninstall the old app first (the APK has been signed with a new key since v1.18).

### New
- **Hearted comments.** Comments the channel gave a heart now show it beside their time, for example `2 days ago · ❤ by @channel`, as on YouTube's website and phone app. YouTube's TV app never shows hearts.
  - It covers the first 200 comments of each video.
  - It is on by default. Turn it off under **Settings > Player controls > Hearted comments**. It is off in YT Dummy mode.

### Also in v1.19
- **A steadier start** (1.19.2): far fewer "service did not start" notices. The service keeps YouTube's page for when YouTube is slow.
- **Sign-in on Tizen 5.0 and older** (1.19.1): the Tizen 5.0 package runs in Samsung's own YouTube engine again, as 1.14 and 1.15 did. *Sign in with your remote* is back. That package does not update itself.
- **View as: Video, Audio only or Lyrics, for everyone** (#46).
- **No black box behind the video title and time** (#49).

The `.wgt` files are unsigned: install them with Apps2Samsung, Tizen Homebrew or Tizen Studio, which sign them for your TV.
