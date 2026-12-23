<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/title-en-dark.svg"><img width="846" src="docs/readme/title-en-light.svg" alt="The shot changes. The motion doesn’t stop"></picture></h3>

<p align="center">Dove is a transition and camera-move plugin for After Effects, with 121 effects and a core rewritten in Rust. Park the playhead on a frame and the change peaks there, while the car keeps driving on both sides of the cut.</p>

<p align="center"><a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-Windows-x64.zip"><b>Get it for Windows</b></a> &nbsp;·&nbsp; <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-macOS.zip"><b>Get it for macOS</b></a> &nbsp;·&nbsp; <a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#compare">Try it in the browser</a> &nbsp;·&nbsp; <a href="source/rust-next">Read the source</a></p>

<p align="center"><a href="README.md">中文</a> · <b>English</b> · <a href="README.ko.md">한국어</a></p>

<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#compare"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/pan-still.webp"><img width="100%" src="docs/readme/pan.webp" alt="Liquid metal sweeps across a car shot on a screen and leaves a different shot behind"></picture></a></p>

<p align="center"><sub>The liquid metal is a 3D animation made for this page, not one of the plugin’s effects. The real ones start below, and you can try them.</sub></p>

<br>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/wall-en-dark.svg"><img width="846" src="docs/readme/wall-en-light.svg" alt="121 effects on one wall"></picture></h3>

<p align="center">Every tile is a real AE 2027 render, 12 frames each, 1,452 in all. Open the wall on the website to see what each one is called and how it works. Names and notes are in Chinese, as they are in the plugin.</p>

<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#effects"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/wall-still.webp"><img width="100%" src="docs/readme/wall.webp" alt="121 effects on one wall"></picture></a></p>

<div align="center">

| Matched blends | Film light | Fluid optics | AI subject | Glitch and time | 3D camera |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 19 | 20 | 28 | 10 | 27 | 17 |

</div>

<p align="center"><a href="EFFECTS.md"><b>Full parameter list</b></a></p>

<br>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/curve-en-dark.svg"><img width="846" src="docs/readme/curve-en-light.svg" alt="Fast where the cut is"></picture></h3>

<p align="center">I took 14 car films and music videos apart frame by frame: 8,894 frames, 157 cuts. The median transition lasts just 133.3 milliseconds, about 8 frames at 60 fps. The default Silk curve follows that. It starts slowly, races through the cut and settles.</p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/silk-en-dark.svg"><img width="846" src="docs/readme/silk-en-light.svg" alt="Silk: Progress / Speed"></picture></p>

<br>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/panel-en-dark.svg"><img width="846" src="docs/readme/panel-en-light.svg" alt="It lives inside After Effects"></picture></h3>

<p align="center">The panel docks beside the timeline. Click an effect and it builds an adjustment layer on the cut. Every layer stays editable, and you can delete the effect from the panel. While you preview, it leaves AE alone.</p>

<p align="center"><img width="100%" src="docs/media/ui/ae2027-live-workspace.webp" alt="The After Effects 2027 workspace with the Dove panel docked on the right"></p>

| <img src="docs/media/ui/ui-library.webp" alt="The library, 104 effects"> | <img src="docs/media/ui/ui-curves.webp" alt="Speed curves that trade with AE keyframes"> | <img src="docs/media/ui/ui-camera.webp" alt="17 camera moves in 3D"> |
| :---: | :---: | :---: |
| The library, 104 effects | Speed curves that trade with AE keyframes | 17 camera moves in 3D |

<br>

<p align="center">Shot timing, speed curves, picture analysis and beat detection run in four WebAssembly modules compiled from Rust. This build, f8c76876, mostly fixes the picture.</p>

| 1.1 s | 100 / 104 | 27 | 121 |
| :---: | :---: | :---: | :---: |
| from clicking a card to seeing its sliders<br><sub>Real footage, AE 2027, my PC. Median of 21 clicks on 5 cards</sub> | match the original byte for byte at zero strength<br><sub>AE 2027, 8-bit, placeholder footage, measured before the last fix went in. The other 4 are subject cards, which decline to run at the position tested</sub> | cards no longer make opaque footage see-through<br><sub>White flash, slice shift, liquid and others. Apart from the subject cutout, which is meant to be see-through, the new previews have no semi-transparent pixels</sub> | previews captured again<br><sub>12 frames each, all from this build in AE 2027</sub> |

<p align="center">Smart match, ink and gradient wipe no longer jump back a frame at the cut.</p>

<br>

<a id="install"></a>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/install-en-dark.svg"><img width="846" src="docs/readme/install-en-light.svg" alt="Three steps to install"></picture></h3>

1. **Quit AE and unzip everything**\
   Save your project and quit After Effects and aerender. Unzip to an ordinary local folder with 1.5 GB free on Windows or 1 GB on macOS. Use Finder on a Mac. Keep that folder for upgrades and rollbacks.
2. **Check, then install**\
   Run 校验文件 (check files). When it passes, run 安装或升级 (install or upgrade). They end in .cmd on Windows and .command on macOS. You’re done when you see f8c76876 and 安装成功 (installed).
3. **Open it in AE**\
   In Preferences → Scripting & Expressions, allow scripts to write files and access the network. Then choose Window → Extensions → 德芙 Dove Rust.

No separate Node, Python or model downloads. It can sit next to an older version of Dove without conflict. The plugin’s interface is in Chinese.\
The source folder and the source ZIP are still the previous build, 5f5c1dd8, not f8c76876.

| | | SHA-256 |
| :--- | ---: | :--- |
| **[Windows 10 / 11](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-Windows-x64.zip)**<br><sub>Dove-Windows-x64.zip</sub> | 392 MB | <sub><code>1608d07f4036a8d4f4d65a55248623d1<br>4a4df64b0d6abb11c0a97bc60129e918</code></sub> |
| **[macOS, Apple silicon and Intel](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-macOS.zip)**<br><sub>Dove-macOS.zip</sub> | 202 MB | <sub><code>623a10e5e287d92e9286f7fcfbfd6630<br>8c9dab9e07b75cbd479dade8103e7f24</code></sub> |
| **[Source and test kit, build 5f5c1dd8](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/DoveRust-5f5c1dd8-.zip)**<br><sub>DoveRust-5f5c1dd8-.zip</sub> | 93 MB | <sub><code>01b600f23695bf0b2b0427c38062d6d7<br>a94f8b6d3b1c8a4d6a8144763fa605dc</code></sub> |

> [!IMPORTANT]
> **The macOS build has not been tested on a real Mac**\
> The package passed offline checks, but it has not run in AE on Apple silicon or Intel hardware. Cutouts and depth effects need macOS 14 or later. If you can try it, tell me how it goes in Issues.\
> Not tested yet in this build: export, save and reopen, undo, and a speed comparison with the previous build on real footage. The installer accepts After Effects 2022 to 2027, but only AE 2027 has been tested.

<p align="center"><a href="INSTALL.md">Panel won’t open, or you want to roll back</a> &nbsp;·&nbsp; <a href="ENGINEERING.md">How it was built</a> &nbsp;·&nbsp; <a href="ARCHITECTURE.md">Architecture</a> &nbsp;·&nbsp; <a href="SHA256SUMS.txt">Checksums</a></p>

<br>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/chat-en-dark.svg"><img width="846" src="docs/readme/chat-en-light.svg" alt="Stuck in the middle of an edit? Ask me"></picture></h3>

<p align="center">Message me on WeChat or leave a note in Issues. Chinese, English and Korean are all fine.</p>

<p align="center"><a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new/choose"><b>Open an issue</b></a> &nbsp;·&nbsp; <a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/en.html#contact">WeChat · IXX7oqIZ</a></p>

---

<sub>An independent third-party plugin, not affiliated with or endorsed by Adobe. <a href="NOTICE.md">Copyright and licenses</a></sub>
