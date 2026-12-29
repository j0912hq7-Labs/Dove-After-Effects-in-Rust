<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/hero-still.webp"><img width="100%" src="docs/readme/hero.webp" alt="A champagne ribbon sweeps over a chocolate bar and uncovers 121 effects"></picture></a></p>

<h1 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/title-en-dark.svg"><img width="846" src="docs/readme/title-en-light.svg" alt="Cuts that melt"></picture></h1>

<p align="center">A transition and camera-move plugin for After Effects: 121 effects, with a core written in Rust.<br>Click a card and the effect lands on the cut, while both shots keep moving.</p>

<p align="center"><a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-Windows-x64.zip"><img width="49%" src="docs/readme/get-win-en.svg" alt="Get it for Windows, 392 MB"></a> <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-macOS.zip"><img width="49%" src="docs/readme/get-mac-en.svg" alt="Get it for macOS, 202 MB"></a></p>

<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#effects"><b>Open the site and break off a piece</b></a> &nbsp;·&nbsp; <a href="README.md">中文</a> · <b>English</b> · <a href="README.ko.md">한국어</a></p>

<p align="center"><sub><a href="LICENSE">MIT (author’s work only)</a> · <a href="NOTICE.md">Scope and third-party notices</a></sub></p>


## What’s new


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#new"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/panel-still.webp"><img width="100%" src="docs/readme/panel.webp" alt="A gold line pushes the old panel aside, uncovers the new chocolate panel, then shows adjusting, curves and shake"></picture></a></p>

- **Panel** Metal grey became cocoa. The sliders you use most come first, the rest are grouped by timing, reveal, light and texture
- **Icon** A piece of chocolate and a ribbon <img height="22" align="top" src="docs/media/ui/icon-old.svg" alt=""> → <img height="22" align="top" src="docs/favicon.svg" alt="">
- **Speed** From click to adjustment, the median fell from 5.2 s to 1.2 s
- **Picture** 27 cards no longer leak see-through pixels
- **Cut** Smart match, ink bleed and gradient wipe no longer jump back a frame
- **Previews** All 121 rendered again in AE 2027


## How fast


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#speed"><img width="100%" src="docs/readme/race-en.svg" alt="The same card: ready in 1.2 seconds in the new version, 5.2 in the old one, 4.3 times as fast"></a></p>

- **75 ms** from changing a value to a steady picture, median. It used to be 102.
- **50 ms or less** for every frame while dragging a slider for 30 seconds.
- **1 write** to AE, on release, however long you drag.

**Where the time was saved**

1. Reading 600 colour points: each used to be worked out three times, now once. 1.61 s became 0.56 s.
2. The memory check no longer blocks the way. It runs while frames are fetched.
3. Try another card on the same cut and the earlier analysis is used again.

<sub>Test conditions: 4K portrait, 8-bit, placeholder footage, AE 2027, my PC, 5 cards, 20 clicks per version. The new figures come from a build just before release. The released f8c76876 took a median of 1.1 s and at most 2.1 s over 21 clicks on real footage.</sub>


## How smooth


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#physics"><img width="100%" src="docs/readme/silk-en.svg" alt="The smooth curve: a slow start, a fast cut, a steady landing, and how far each of the eight frames has got"></a></p>

A slow start, a fast cut, a steady landing. A curve takes up to 128 points and can read AE time remapping.

[**Try it in the browser: set the strength, pull the curve, step frame by frame**](https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#physics)


## How much it can do


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#effects"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/wall-still.webp"><img width="100%" src="docs/readme/wall.webp" alt="36 effects playing at once, every picture rendered in AE 2027"></picture></a></p>

<sub>36 of the 121 effects. Every picture was rendered in AE 2027.</sub>

Matched blends **19** · Cinematic light **20** · Fluid optics **28** · AI subject **10** · Glitch and time **27** · 3D camera **17**

- **104 + 17** 104 transitions and 17 camera moves in 3D, free to stack.
- **100 / 104** match the source byte for byte at zero strength. 8-bit, placeholder footage, a build just before release. The other 4 are subject cards. They could not follow the subject at the position tested, so they said why and left the footage alone.
- **32-bit** Highlights at 3.0 survive in all 104 transitions.

[**All 121 effects and their settings (Chinese)**](EFFECTS.md)


## How it was updated


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#how"><img width="100%" src="docs/readme/seal-en.svg" alt="27 of 121 cards leak see-through pixels, then a ribbon passes over and seals them all"></a></p>

The footage was opaque, yet pixels near the cut turned see-through. The main cause: the wipe was stretched along with the warp, so it no longer lined up with the matte of the next shot. I added a gate before the picture leaves: if the footage was opaque, the result must be too. Then I rendered all 121 cards again and checked every pixel.

<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#how"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/leak-still.webp"><img width="100%" src="docs/readme/leak.webp" alt="The same frame: holes shown as grey squares on the left before the fix, a full picture on the right after it"></picture></a></p>

<sub>The worst frame, slice shift, frame 8: 53,721 pixels leaked before the fix, 0 after.</sub>

Shot timing, curves, picture analysis and beats are computed by 4 WebAssembly modules built from 6 Rust crates, all on your own computer.

[How it was written (Chinese)](ENGINEERING.md) · [Architecture (Chinese)](ARCHITECTURE.md)


<a id="install"></a>
## Install it


<p align="center"><a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-Windows-x64.zip"><img width="49%" src="docs/readme/get-win-en.svg" alt="Get it for Windows, 392 MB"></a> <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-macOS.zip"><img width="49%" src="docs/readme/get-mac-en.svg" alt="Get it for macOS, 202 MB"></a></p>

1. **Quit AE and unzip everything**\
   Use an ordinary local folder with 1.5 GB free on Windows or 1 GB on macOS, and keep it for upgrades and rollbacks. Use Finder on a Mac.
2. **Check, then install**\
   Run 校验文件 (check files). When it passes, run 安装或升级 (install or upgrade). You’re done when you see f8c76876 and 安装成功 (installed).
3. **Open the panel**\
   Window → Extensions → 德芙 Dove Rust. In Preferences → Scripting & Expressions, allow scripts to write files and access the network. AE has one switch for both. The panel uses it to write previews and never goes online.

Not tested yet: export, saving and reopening, undo, and an old-versus-new speed comparison on real footage. Work on a copy of your project first.

No Node, Python or model download needed. An older version can stay. Cutouts and depth on a Mac need macOS 14 or later. The installer supports AE 2022 to 2027; the numbers above were measured in AE 2027 on Windows. The panel’s interface is in Chinese.

<details>
<summary>SHA-256 checksums</summary>

`Dove-Windows-x64.zip`

```text
1608d07f4036a8d4f4d65a55248623d14a4df64b0d6abb11c0a97bc60129e918
```

`Dove-macOS.zip`

```text
623a10e5e287d92e9286f7fcfbfd66308c9dab9e07b75cbd479dade8103e7f24
```

</details>

The source is still the previous build, 5f5c1dd8: <a href="source/rust-next">folder</a>, <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/DoveRust-5f5c1dd8-.zip">ZIP</a> (93 MB)

[Trouble installing, or going back (Chinese)](INSTALL.md) · [Checksums](SHA256SUMS.txt)


## Stuck on an edit? Ask me


Chat on WeChat or leave a note in Issues.

[**Open an issue**](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new/choose) · [WeChat · IXX7oqIZ](https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#contact)

## Copyright and licences

The [MIT licence](LICENSE) covers only the original parts of the code, documentation, website and demo artwork that j0912hq7-Labs owns and can license separately. Third-party runtimes, scripts, models, fonts and datasets retain their own terms. This grant excludes the installers as a whole and components with unresolved provenance or licensing. See [licence scope and third-party notices](NOTICE.md).

---

<sub>An independent third-party plugin, not affiliated with Adobe. <a href="NOTICE.md">Copyright and licences</a></sub>
