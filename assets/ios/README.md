# iOS artwork

App icon and launch screen for the iOS app, in the game's blue table theme. Everything here is written by
`python3 scripts/make_ios_assets.py` (needs fonttools, brotli, Pillow and google-chrome); edit the script, not the files.

| Path | What it is |
|---|---|
| `AppIcon.appiconset/` | Xcode app icon set: copy into the app's `Assets.xcassets`. Holds the 1024 master and every iPhone and iPad size, with `Contents.json`. No alpha channel. |
| `icon-1024.png` | The 1024x1024 icon master on its own. |
| `launch/launch-logo.png`, `@2x`, `@3x` | The logo on a transparent background, 320x104 points. For a launch screen that centres an image on a colour (`UILaunchScreen` with `UIImageName` and `UIColorName`). |
| `launch/launch-screen.png` | 2732x2732 full picture: the logo on the table. Show it aspect-fill; the middle 1000px, which holds the logo, survives the crop on every iPhone and iPad. |
| `src/*.svg` | Vector sources of the three pictures, lettering converted to outlines. |

Launch background colour: `#2f5fae` (the blue `--table` token in `src/theme/tokens.css`).

The icon carries no lettering: a bubble question mark and stars only.
