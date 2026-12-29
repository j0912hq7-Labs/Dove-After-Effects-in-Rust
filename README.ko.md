<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/hero-still.webp"><img width="100%" src="docs/readme/hero.webp" alt="샴페인색 리본이 초콜릿 판을 쓸고 지나가며 효과 121개를 드러낸다"></picture></a></p>

<h1 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/title-ko-dark.svg"><img width="846" src="docs/readme/title-ko-light.svg" alt="컷이 녹는다"></picture></h1>

<p align="center">After Effects용 전환과 카메라 무브 플러그인입니다. 효과 121개, 계산 코어는 Rust로 만들었습니다.<br>카드를 누르면 효과가 컷 위에 놓이고, 앞뒤 장면은 계속 움직입니다.</p>

<p align="center"><a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-Windows-x64.zip"><img width="49%" src="docs/readme/get-win-ko.svg" alt="Windows용 받기, 392 MB"></a> <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-macOS.zip"><img width="49%" src="docs/readme/get-mac-ko.svg" alt="macOS용 받기, 202 MB"></a></p>

<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#effects"><b>사이트에서 한 조각 떼어 보기</b></a> &nbsp;·&nbsp; <a href="README.md">中文</a> · <a href="README.en.md">English</a> · <b>한국어</b></p>

<p align="center"><sub><a href="LICENSE">저자 창작물에만 MIT 적용</a> · <a href="NOTICE.md">적용 범위 및 제3자 고지</a></sub></p>


## 무엇이 바뀌었나


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#new"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/panel-still.webp"><img width="100%" src="docs/readme/panel.webp" alt="금색 선이 이전 패널을 밀어내고 초콜릿색 새 패널이 나타난 뒤 조절, 곡선, 흔들림을 차례로 보여 준다"></picture></a></p>

- **패널** 금속 회색을 코코아색으로 바꿨습니다. 자주 쓰는 슬라이더를 앞에 두고 나머지는 리듬, 드러남, 빛, 질감으로 묶었습니다
- **아이콘** 초콜릿 한 조각과 리본 하나 <img height="22" align="top" src="docs/media/ui/icon-old.svg" alt=""> → <img height="22" align="top" src="docs/favicon.svg" alt="">
- **속도** 클릭에서 조절까지 중앙값 5.2초에서 1.2초로
- **화면** 카드 27장에서 반투명 픽셀이 더 새지 않습니다
- **컷** 스마트 매치, 잉크 번짐, 그라데이션 와이프가 더 이상 한 프레임 뒤로 튀지 않습니다
- **미리보기** 121장을 모두 AE 2027에서 다시 렌더링했습니다


## 얼마나 빠른가


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#speed"><img width="100%" src="docs/readme/race-ko.svg" alt="같은 카드에서 새 버전은 1.2초, 이전 버전은 5.2초 만에 조절할 수 있다. 속도는 이전의 4.3배"></a></p>

- **75밀리초** 값을 바꾸고 화면이 안정될 때까지의 중앙값. 이전에는 102밀리초였습니다.
- **50밀리초 이내** 슬라이더를 30초 동안 끌어도 모든 프레임이 이 안에 듭니다.
- **1번** 얼마나 오래 끌든 손을 뗄 때 AE에 한 번만 씁니다.

**어디서 줄였나**

1. 색 600점을 읽을 때 한 점을 세 번 계산하던 것을 한 번으로 줄였습니다. 1.61초가 0.56초가 되었습니다.
2. 메모리 확인이 앞을 막지 않고 화면을 가져오는 동안 돌아갑니다.
3. 같은 컷에서 다른 카드를 누르면 앞서 한 분석을 이어 씁니다.

<sub>시험 조건: 4K 세로, 8비트, 임시 소재, AE 2027, 제 컴퓨터, 카드 5장, 버전마다 20번 클릭. 새 버전의 수치는 출시 직전 빌드에서 쟀습니다. 출시한 f8c76876은 실제 소재에서 21번 클릭해 중앙값 1.1초, 가장 느릴 때 2.1초였습니다.</sub>


## 얼마나 부드러운가


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#physics"><img width="100%" src="docs/readme/silk-ko.svg" alt="부드러움 곡선: 천천히 시작해 컷에서 빨라지고 안정되게 끝난다. 8프레임이 각각 얼마나 바뀌었는지 보여 준다"></a></p>

천천히 시작해 컷에서 빨라지고 안정되게 끝납니다. 곡선 하나에 점을 128개까지 넣을 수 있고 AE의 시간 리매핑도 읽습니다.

[**브라우저에서 강도를 조절하고, 곡선을 당기고, 한 프레임씩 넘겨 보세요**](https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#physics)


## 무엇을 할 수 있나


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#effects"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/wall-still.webp"><img width="100%" src="docs/readme/wall.webp" alt="효과 36개가 동시에 재생된다. 모든 화면은 AE 2027에서 렌더링했다"></picture></a></p>

<sub>효과 121개 가운데 36개입니다. 모든 화면은 AE 2027에서 렌더링했습니다.</sub>

내용 연결 **19** · 시네마틱 조명 **20** · 유체 광학 **28** · AI 피사체 **10** · 글리치와 시간 **27** · 3D 카메라 **17**

- **104 + 17** 전환 104개와 3D 카메라 무브 17개를 겹쳐 쓸 수 있습니다.
- **100 / 104** 강도 0에서 원본과 바이트까지 같습니다. 8비트, 임시 소재, 출시 직전 빌드 기준입니다. 나머지 4장은 피사체 카드로, 시험한 위치에서 피사체를 따라가지 못해 이유를 알리고 원본을 그대로 두었습니다.
- **32비트** 전환 104개 모두 밝기 3.0의 하이라이트를 지킵니다.

[**효과 121개와 모든 설정 (중국어)**](EFFECTS.md)


## 어떻게 업데이트했나


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#how"><img width="100%" src="docs/readme/seal-ko.svg" alt="카드 121장 중 27장에서 반투명 픽셀이 새다가 리본이 지나가면 모두 막힌다"></a></p>

소재는 불투명한데 컷 근처 픽셀이 반투명해졌습니다. 주된 원인은 와이프가 왜곡과 함께 늘어나 다음 장면의 매트와 어긋난 것입니다. 화면이 나가기 전에 관문을 하나 두어, 소재가 불투명했다면 결과도 반드시 불투명하게 했습니다. 그리고 121장을 다시 렌더링해 픽셀마다 확인했습니다.

<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#how"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/leak-still.webp"><img width="100%" src="docs/readme/leak.webp" alt="같은 프레임. 왼쪽은 고치기 전이라 회색 격자 같은 구멍이 있고, 오른쪽은 고친 후라 온전하다"></picture></a></p>

<sub>가장 심한 프레임, 슬라이스 어긋남 8번째: 고치기 전에는 53,721픽셀이 샜고, 고친 후에는 0개입니다.</sub>

장면 시간, 곡선, 화면 분석, 박자는 Rust 크레이트 6개로 만든 WebAssembly 모듈 4개가 모두 사용자 PC에서 계산합니다.

[어떻게 만들었나 (중국어)](ENGINEERING.md) · [구조 (중국어)](ARCHITECTURE.md)


<a id="install"></a>
## 설치하기


<p align="center"><a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-Windows-x64.zip"><img width="49%" src="docs/readme/get-win-ko.svg" alt="Windows용 받기, 392 MB"></a> <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-macOS.zip"><img width="49%" src="docs/readme/get-mac-ko.svg" alt="macOS용 받기, 202 MB"></a></p>

1. **AE를 끝내고 모두 압축 풀기**\
   일반 로컬 폴더를 쓰세요. Windows는 1.5 GB, macOS는 1 GB가 필요합니다. 업그레이드와 되돌리기에 쓰이니 지우지 마세요. Mac에서는 Finder로 푸세요.
2. **확인한 뒤 설치**\
   校验文件(파일 확인)을 실행하고, 통과하면 安装或升级(설치 또는 업그레이드)를 실행하세요. f8c76876과 安装成功(설치 완료)이 보이면 끝입니다.
3. **패널 열기**\
   창 → 확장 → 德芙 Dove Rust. 환경설정의 스크립팅 및 표현식에서 스크립트의 파일 쓰기와 네트워크 접근을 허용하세요. AE에서는 둘이 한 스위치입니다. 패널은 미리보기를 쓰는 데만 이용하고 인터넷에 연결하지 않습니다.

아직 확인하지 않은 것: 내보내기, 저장 후 다시 열기, 실행 취소, 실제 소재에서의 새 버전과 이전 버전 속도 비교. 처음에는 프로젝트를 복사해서 쓰세요.

Node, Python, 모델을 따로 받을 필요가 없습니다. 이전 버전은 그대로 두어도 됩니다. Mac에서 피사체 분리와 깊이 효과에는 macOS 14 이상이 필요합니다. 설치 파일은 AE 2022부터 2027까지 지원하며, 위 수치는 Windows의 AE 2027에서 쟀습니다. 패널 화면은 중국어입니다.

<details>
<summary>SHA-256 체크섬</summary>

`Dove-Windows-x64.zip`

```text
1608d07f4036a8d4f4d65a55248623d14a4df64b0d6abb11c0a97bc60129e918
```

`Dove-macOS.zip`

```text
623a10e5e287d92e9286f7fcfbfd66308c9dab9e07b75cbd479dade8103e7f24
```

</details>

소스는 아직 이전 빌드 5f5c1dd8입니다: <a href="source/rust-next">소스 폴더</a>, <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/DoveRust-5f5c1dd8-.zip">소스 ZIP</a>(93 MB)

[설치가 안 되거나 되돌리고 싶을 때 (중국어)](INSTALL.md) · [체크섬](SHA256SUMS.txt)


## 편집하다 막히면 물어보세요


WeChat으로 이야기하거나 Issues에 남겨 주세요.

[**Issues에 남기기**](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new/choose) · [WeChat · IXX7oqIZ](https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/ko.html#contact)

## 저작권과 라이선스

[MIT 라이선스](LICENSE)는 코드, 문서, 웹사이트, 시연 이미지 중 j0912hq7-Labs가 저작권을 보유하고 별도로 허가할 수 있는 창작 부분에만 적용됩니다. 제3자 런타임, 스크립트, 모델, 글꼴과 데이터셋에는 원래의 조건이 유지됩니다. 설치 패키지 전체와 출처 또는 라이선스가 확인되지 않은 구성 요소는 적용 대상에서 제외됩니다. 자세한 내용은 [적용 범위와 제3자 고지](NOTICE.md)를 참고하세요.

---

<sub>독립적으로 개발한 서드파티 플러그인이며 Adobe와 제휴 관계가 없습니다. <a href="NOTICE.md">저작권과 라이선스</a></sub>
