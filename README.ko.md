<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/title-ko-dark.svg"><img width="846" src="docs/readme/title-ko-light.svg" alt="장면은 바뀌고, 움직임은 이어집니다"></picture></h3>

<p align="center">Dove는 After Effects 2022–2027용 전환 및 카메라 플러그인입니다. 효과는 121가지이고 계산 엔진은 Rust로 작성했습니다. 재생 헤드를 세운 프레임에서 변화가 가장 강해지고, 컷 앞뒤에서 자동차는 계속 달립니다.</p>

<p align="center"><a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/Dove-Windows-x64.zip"><b>Windows용 받기</b></a> &nbsp;·&nbsp; <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/Dove-macOS.zip"><b>macOS용 받기</b></a> &nbsp;·&nbsp; <a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#compare">브라우저에서 써 보기</a> &nbsp;·&nbsp; <a href="source/rust-next">소스 보기</a></p>

<p align="center"><a href="README.md">中文</a> · <a href="README.en.md">English</a> · <b>한국어</b></p>

<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#compare"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/pan-still.webp"><img width="100%" src="docs/readme/pan.webp" alt="액체 금속이 화면 속 자동차 장면을 쓸고 지나가면 다른 장면이 나타납니다"></picture></a></p>

<p align="center"><sub>이 액체 금속은 페이지를 위해 만든 3D 애니메이션이며 플러그인 효과가 아닙니다. 실제 효과는 바로 아래에서 직접 써 볼 수 있습니다.</sub></p>

<br>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/wall-ko-dark.svg"><img width="846" src="docs/readme/wall-ko-light.svg" alt="효과 121가지를 한 벽에"></picture></h3>

<p align="center">모든 칸은 AE 2027에서 실제로 렌더링한 화면입니다. 칸마다 12프레임, 모두 1,452프레임입니다. 벽을 누르면 웹사이트에서 효과별 이름과 작동 방식을 볼 수 있습니다. 이름과 설명은 플러그인과 같은 중국어입니다.</p>

<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#effects"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/wall-still.webp"><img width="100%" src="docs/readme/wall.webp" alt="효과 121가지를 한 벽에"></picture></a></p>

<div align="center">

| 장면 연결 | 영화 조명 | 유체 광학 | AI 피사체 | 글리치와 시간 | 3D 카메라 |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 19 | 20 | 28 | 10 | 27 | 17 |

</div>

<p align="center"><a href="EFFECTS.md"><b>전체 매개변수</b></a></p>

<br>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/curve-ko-dark.svg"><img width="846" src="docs/readme/curve-ko-light.svg" alt="컷에서 가장 빠르게"></picture></h3>

<p align="center">자동차 영상과 뮤직비디오 14편을 프레임 단위로 재 봤습니다. 8,894프레임에 컷은 157개였습니다. 전환 길이의 중앙값은 133.3밀리초, 60fps에서 약 8프레임입니다. 기본 곡선 “실크”는 이 값을 따릅니다. 천천히 출발해 컷을 빠르게 지나고 안정적으로 멈춥니다.</p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/silk-ko-dark.svg"><img width="846" src="docs/readme/silk-ko-light.svg" alt="실크: 진행률 / 변화 속도"></picture></p>

<br>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/panel-ko-dark.svg"><img width="846" src="docs/readme/panel-ko-light.svg" alt="After Effects 안에서 바로"></picture></h3>

<p align="center">패널은 타임라인 옆에 붙습니다. 효과를 누르면 컷 위에 조정 레이어를 만들어 줍니다. 레이어는 모두 계속 수정할 수 있고, 실행 취소 한 번이면 사라집니다. 강도를 0으로 내리면 원본과 픽셀까지 같아집니다. 미리 보기 중에는 AE를 방해하지 않습니다.</p>

<p align="center"><img width="100%" src="docs/media/ui/ae2027-live-workspace.webp" alt="오른쪽에 Dove 패널이 붙은 After Effects 2027 작업 영역"></p>

| <img src="docs/media/ui/ui-library.webp" alt="전환 라이브러리, 효과 104가지"> | <img src="docs/media/ui/ui-curves.webp" alt="AE 키프레임과 주고받는 속도 곡선"> | <img src="docs/media/ui/ui-camera.webp" alt="3D 카메라 움직임 17가지"> |
| :---: | :---: | :---: |
| 전환 라이브러리, 효과 104가지 | AE 키프레임과 주고받는 속도 곡선 | 3D 카메라 움직임 17가지 |

<br>

<a id="install"></a>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/install-ko-dark.svg"><img width="846" src="docs/readme/install-ko-light.svg" alt="설치는 세 단계"></picture></h3>

1. **AE를 끄고 전부 압축 풀기**\
   프로젝트를 저장하고 After Effects와 aerender를 모두 종료하세요. 일반 로컬 폴더에 압축을 풉니다. Windows는 600 MB, macOS는 450 MB가 필요하고 Mac에서는 Finder로 푸세요. 업그레이드와 되돌리기에 쓰이니 폴더를 지우지 마세요.
2. **확인한 뒤 설치**\
   校验文件(파일 확인)을 실행하고, 통과하면 安装或升级(설치 또는 업그레이드)를 실행하세요. Windows는 .cmd, macOS는 .command입니다. 5f5c1dd8과 安装成功(설치 완료)이 보이면 끝입니다.
3. **AE에서 열기**\
   환경 설정 → 스크립팅 및 표현식에서 스크립트의 파일 쓰기와 네트워크 접근을 허용하세요. 그런 다음 창 → 확장 → 德芙 Dove Rust를 누르세요.

Node, Python, 모델을 따로 받을 필요가 없습니다. 이전 버전 Dove와 함께 두어도 충돌하지 않습니다. 플러그인 화면은 중국어입니다.

| | | SHA-256 |
| :--- | ---: | :--- |
| **[Windows 10 / 11](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/Dove-Windows-x64.zip)**<br><sub>Dove-Windows-x64.zip</sub> | 392 MB | <sub><code>14f44bf912f884cef7a9d50831c4284b<br>6fe4977c53da9e0a5f76e3648d8adced</code></sub> |
| **[macOS, Apple 실리콘과 Intel](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/Dove-macOS.zip)**<br><sub>Dove-macOS.zip</sub> | 203 MB | <sub><code>22131a7e1d30c72515732a2ce7bbc423<br>69bc582b0fefd31aa56250a0123ca92f</code></sub> |
| **[소스와 검증 도구](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/DoveRust-5f5c1dd8-.zip)**<br><sub>DoveRust-5f5c1dd8-.zip</sub> | 93 MB | <sub><code>01b600f23695bf0b2b0427c38062d6d7<br>a94f8b6d3b1c8a4d6a8144763fa605dc</code></sub> |

> [!IMPORTANT]
> **macOS 버전은 실제 Mac에서 아직 테스트하지 못했습니다**\
> 설치 파일은 오프라인 검사를 통과했지만 Apple 실리콘이나 Intel Mac의 AE에서 실행해 보지는 않았습니다. 피사체 분리와 깊이 효과에는 macOS 14 이상이 필요합니다. 써 보실 수 있다면 Issues에 결과를 알려 주세요.

<p align="center"><a href="INSTALL.md">패널이 안 열리거나 이전 버전으로 돌아가려면</a> &nbsp;·&nbsp; <a href="ENGINEERING.md">어떻게 만들었는지</a> &nbsp;·&nbsp; <a href="ARCHITECTURE.md">구조</a> &nbsp;·&nbsp; <a href="SHA256SUMS.txt">체크섬 목록</a></p>

<br>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/chat-ko-dark.svg"><img width="846" src="docs/readme/chat-ko-light.svg" alt="편집하다 막히면 물어보세요"></picture></h3>

<p align="center">WeChat으로 연락하거나 Issues에 글을 남겨 주세요. 중국어, 영어, 한국어 모두 괜찮습니다.</p>

<p align="center"><a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new/choose"><b>Issues에 남기기</b></a> &nbsp;·&nbsp; <a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#contact">WeChat · IXX7oqIZ</a></p>

---

<sub>독립적으로 개발한 서드파티 플러그인이며 Adobe와 관련이 없습니다. <a href="NOTICE.md">저작권과 라이선스</a></sub>
