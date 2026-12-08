## UltimatiumTube Stable v1.19.2

**Which file:** UltimatiumTube is supported on Tizen 3.0 and newer.
- Tizen 5 or under (3.0, 4.0, 5.0): `UltimatiumTubetizen5.0.wgt`
- Tizen 5.5 or above: `UltimatiumTubetizen5.5.wgt`
- Android TV, Google TV, Fire TV: `UltimatiumTube.apk`

**Tizen 5.5 and above: install this `.wgt` once** to get the steadier start. The fixes are in the installed app and its service, which do not update themselves. **Tizen 5.0 and under:** install the new `.wgt` as for every version. Android: if you are coming from v1.17 or older, uninstall the old app first (the APK has been signed with a new key since v1.18).

### Fixed
- **"UltimatiumTube's service did not start" far less often.** The notice also showed when the service was running and YouTube was only slow to answer it. Now:
  - The app waits up to 20 seconds for its service on a TV that has just been switched on, and asks it to start a second time if needed.
  - It gives YouTube more time and asks twice.
  - The service keeps the last page YouTube gave it and uses that when YouTube is slow, so the full app loads instead of the browser version.
- **The right notice.** If YouTube was slow, the notice says so ("YouTube was slow to answer") instead of blaming the service. Either way the service is tried again the next time YouTube loads, for example after signing in.

### Also in v1.19
- **Sign-in on Tizen 5.0 and older** (1.19.1): the Tizen 5.0 package runs in Samsung's own YouTube engine again, as 1.14 and 1.15 did. *Sign in with your remote* is back. That package does not update itself.
- **View as: Video, Audio only or Lyrics, for everyone** (#46).
- **No black box behind the video title and time** (#49).

The `.wgt` files are unsigned: install them with Apps2Samsung, Tizen Homebrew or Tizen Studio, which sign them for your TV.
