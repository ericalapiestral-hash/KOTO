# KOTO 0.2.0 — 한국어 ↔ 일본어 로컬 AI 번역

Windows 개발용 초기 버전. 대상 PC: Radeon RX 5700 XT (VRAM 8GB), RAM 16GB.
유료 API/계정 없이 로컬에서 번역하는 것이 목표입니다. 전기료 및 모델 최초 다운로드는 별도입니다.

## 버전 변경 기록

- **0.2.0** — 페이지를 80개 영역씩 이어서 번역합니다. 원문과 번역문 동시 보기, 새 게시글 자동 번역, 사용자 사전, 언어·숫자·용어 확인 표시를 추가했습니다. Vulkan 장치를 찾지 못하면 CPU의 1.8B 모델로 전환합니다.
- **0.1.2** — 기존 `b13043` Vulkan·CPU ZIP의 공식 주소와 SHA-256을 대조했습니다. 실행 파일과 DLL을 함께 확인한 뒤 설치하고, 중단된 설치는 다음 실행에서 복구합니다. Vulkan 장치를 모델 다운로드 전에 확인하고 CPU 모드에서는 GPU 사용을 명시적으로 끕니다. 페이지 번역의 주변 문맥에서도 숨겨진 요소와 `inert` 요소를 제외합니다. 번역 검증은 HTTP 오류, 빈 응답, 잘린 응답을 실패로 기록합니다.
- **0.1.1** — 공식 Vulkan·CPU 실행 파일 다운로드 주소와 SHA-256을 고정했습니다. 실패 시 재시도하고 임시 폴더에 압축을 해제합니다.

## 빠른 시작

1. GitHub 저장소를 쓰기 가능한 폴더에 복제하거나 ZIP을 해당 폴더에 압축 해제합니다.
2. 최신 AMD 그래픽 드라이버를 설치한 상태에서 `Start-Quality.cmd`를 실행합니다. 공식 llama.cpp Windows x64 Vulkan 실행 파일 및 공식 Tencent Hy-MT3-7B Q4_K_M 모델(5.15GB)의 다운로드에 각각 Y로 동의합니다. 최초 설치는 인터넷과 충분한 저장 공간이 필요합니다(최소 10GB 여유 권장). 관리자 권한은 요구하지 않습니다.
3. Chrome에서 `chrome://extensions` 접속 → 개발자 모드 활성화 → '압축해제된 확장 프로그램을 로드합니다' → 압축 해제한 `extension` 폴더를 선택합니다.
4. 확장 프로그램 메뉴의 KOTO를 고정한 다음 아이콘을 눌러 사이드 패널을 엽니다.
5. 엔진 창에 표시된 64자리 **로컬 연결 키**를 패널에 붙여 넣고 '연결'을 누릅니다. 이 키는 유료 API 키가 아닙니다. `local/connection-key.txt`에서도 확인할 수 있습니다. 공개하거나 공유하지 마세요. 초기 모델 로딩 중에는 연결에 실패할 수 있으니 준비된 뒤 다시 시도합니다.
6. 텍스트를 입력하고 번역하거나, 일본어/한국어 웹페이지에서 KOTO 아이콘을 클릭한 뒤 페이지 번역 또는 선택 문장 번역을 실행합니다.
7. 사용 후 엔진 콘솔을 종료하면 모델 메모리가 해제됩니다. 다른 모드로 전환할 때도 먼저 엔진을 종료합니다.

## GitHub에서 업데이트

Git으로 복제한 KOTO 폴더에서는 `Update-KOTO.cmd`를 더블클릭해 새 소스 파일을 받습니다. 업데이트를 마친 뒤 `chrome://extensions`에서 KOTO의 새로고침 버튼을 누르세요. 실행 스크립트가 바뀌었다면 엔진을 종료하고 원하는 모드로 다시 실행하세요.

## 모드

| 실행 파일 | 모델 | 가속 |
|---|---|---|
| Start-Quality.cmd | Hy-MT3-7B Q4_K_M (5.15GB) | Vulkan, 자동 GPU 레이어 배치 |
| Start-Fast.cmd | Hy-MT3-1.8B Q8_0 (1.91GB) | Vulkan, 자동 GPU 레이어 배치 |
| Start-CPU.cmd | Hy-MT3-1.8B Q8_0 | CPU 전용 실행 파일, GPU 레이어 0 |

Vulkan 모드는 llama.cpp 자동 배치와 기본 1024 MiB VRAM 여유를 사용합니다. 시작할 때 Vulkan 장치를 찾지 못하면 CPU 런타임과 1.8B 모델을 사용하며, 파일이 없으면 다운로드 동의를 받습니다. `-DisableCpuFallback`은 이 전환을 끄고 `-GpuReserveMiB`는 GPU 메모리 여유를 지정합니다. 모델 로딩이 실패할 때는 고속 모드 또는 CPU 모드를 직접 실행할 수 있습니다.

## 실행 파일을 다운로드하지 못하는 경우

- 공식 배포: https://github.com/ggml-org/llama.cpp/releases/tag/b13043
- 기존 사용자는 엔진을 종료한 뒤 새 ZIP의 소스 파일을 기존 폴더에 덮어쓰고 `chrome://extensions`에서 KOTO를 새로고침하세요. `models`, `engine`, `local` 폴더의 기존 파일을 보존하세요.
- 실행 파일만 따로 확인하려면 PowerShell에서 `powershell -NoProfile -ExecutionPolicy Bypass -File .\Start.ps1 -Mode Quality -InstallRuntimeOnly`를 실행하세요. CPU ZIP은 `-Mode CPU`로 확인합니다. 이 옵션은 ZIP 검증과 압축 해제까지만 수행합니다.
- 수동으로 받은 공식 Windows x64 ZIP은 `engine` 폴더에 원래 파일 이름으로 두면 다음 실행에서 SHA-256 확인 후 설치합니다. 자동 설치 위치는 `engine/vulkan/b13043` 또는 `engine/cpu/b13043`입니다. 이미 압축을 푼 공식 런타임을 사용한다면 `engine/vulkan` 또는 `engine/cpu` 아래에 실행 파일과 DLL을 함께 두고 출처와 체크섬을 직접 확인하세요.
- 공식 모델: https://huggingface.co/tencent/Hy-MT3-7B-GGUF 및 https://huggingface.co/tencent/Hy-MT3-1.8B-GGUF
- `Hy-MT3-7B-Q4_K_M.gguf` 또는 `Hy-MT3-1.8B-Q8_0.gguf`를 `models`에 직접 놓아도 됩니다. 최초 검증에는 Hugging Face 공식 파일 메타데이터 조회가 필요합니다. 모델 다운로드는 중단 시 `.part`부터 재시도를 시도합니다. SHA-256 불일치 또는 이어받기 실패 시 해당 파일을 삭제하고 다시 다운로드하세요.
- 런타임은 2026-12-07 공식 빌드 `b13043`의 Windows x64 Vulkan/CPU ZIP으로 고정하며, 공식 SHA-256과 반드시 대조합니다. 최신 정식 릴리스에 ZIP이 없어서 설치가 실패하던 문제를 수정했습니다. 직접 설치한 런타임은 별도로 검증하세요. 최초 검증된 모델은 매 실행 시 로컬 SHA-256을 확인합니다. 실행 파일 또는 모델은 이 ZIP에 포함되어 있지 않습니다.
- Windows PowerShell 5.1, curl.exe가 필요합니다. `.cmd`는 해당 프로세스에서만 ExecutionPolicy Bypass를 사용합니다. 실행 스크립트 내용은 `Start.ps1`에서 확인 가능합니다.
- 실행 전에 Microsoft Visual C++ x64 런타임이 필요합니다. `MSVCP140.dll` 또는 `VCRUNTIME140.dll` 오류가 표시되면 [Microsoft 공식 x64 재배포 패키지](https://aka.ms/vc14/vc_redist.x64.exe)를 설치하세요. Vulkan 로더는 AMD 그래픽 드라이버와 함께 설치합니다.
- 진단: 프로젝트 폴더에서 `powershell -NoProfile -ExecutionPolicy Bypass -File .\Start.ps1 -Mode Quality -DebugEngine`을 실행하세요. 로그에서 `Radeon RX 5700 XT`와 모델 레이어 오프로딩 수를 확인하세요. Vulkan 장치가 나타나지 않으면 AMD 드라이버를 확인하거나 `Start-CPU.cmd`를 실행하세요. 디버그 모드에서는 테스트 문장만 사용하세요.
- 포트 8765가 다른 앱에 사용 중이면 해당 앱을 중지하세요. 기존 KOTO 엔진이 실행 중이라면 먼저 종료합니다.

## 기능과 제한

- 직접 입력 및 선택 문장 번역, 페이지 번역, 원문 복원, 자동 언어 감지, 자연스러운/충실한 번역 스타일, 주변 텍스트 참고, 패널이 열린 동안 최대 300개 번역 캐시.
- 페이지 표시에서 ‘원문과 번역문’을 선택하면 페이지에 두 문장을 함께 표시합니다. ‘새 게시글도 번역’을 켜고 페이지 번역을 누르면 현재 탭과 패널을 열어 둔 동안 추가되거나 변경된 텍스트를 감지합니다. 탭을 이동하거나 번역 중지를 누르면 자동 번역이 중단됩니다.
- 사용자 사전에 `東京 => 도쿄`처럼 한 줄에 한 방향씩 저장합니다. 사전에서 원문에 등장하는 항목을 모델 지시에 포함하며, 예상 언어·숫자·용어가 빠진 것으로 보이면 번역 결과 확인을 표시합니다. 직접 입력하거나 선택한 문장은 ‘원문 언어로 되번역’으로 의미가 달라진 부분을 비교할 수 있습니다.
- 페이지 번역은 HTML 구조/링크를 보존하기 위해 DOM 텍스트 노드 단위로 적용합니다. 문장이 여러 태그에 걸쳐 있으면 문맥과 어순에 한계가 있습니다. 자동 감지는 한자만 있는 일본어 문장을 다른 언어와 구분하기 어려우므로 일본어→한국어를 직접 선택하세요. 혼합 언어 페이지에서는 수동 방향을 권장합니다.
- 현재 탭에서 확장 아이콘을 다시 누르면 activeTab 권한을 부여할 수 있습니다. Chrome 설정 페이지/Chrome Web Store, iframe, 일부 SPA/Shadow DOM, 이미지, PDF, 동영상 자막은 현재 지원하지 않습니다. 사이트가 번역 후 자체 업데이트한 문장은 원문 복원 시 덮어쓰지 않습니다. 페이지 새로 고침으로 원래 사이트 상태로 돌아갈 수 있습니다.
- 사이드 패널을 닫거나 엔진을 종료하면 진행 중 요청이 중단될 수 있습니다. 중지 후에도 이미 적용된 번역은 유지됩니다. 원문 복원 버튼을 사용하세요.
- 언어·숫자·사전 확인은 검토할 곳을 찾는 데 사용합니다. 의미의 정확성, 경어, 부정, 뉘앙스는 참고 번역과 함께 직접 평가합니다.

## 개인정보 및 보안

확장 프로그램의 모델 요청은 고정된 `http://127.0.0.1:8765`만 사용합니다. 서버는 루프백에만 바인딩하고, 무작위 연결 키를 요구합니다. 모델 호출에는 도구 실행이나 외부 네트워크가 필요하지 않습니다. 엔진은 다운로드가 끝난 후 `--offline`을 사용하고, 기본 실행은 로그를 비활성화합니다. 입력 폼/편집 영역 및 숨김 요소는 페이지 번역에서 제외합니다. 번역 캐시는 패널 메모리에 유지하며 Chrome 로컬 저장소에는 키, 설정, 사용자가 입력한 사전을 저장합니다.

## 번역 품질 및 테스트

- `Test-Translation.cmd`: 엔진이 실행 중일 때 일본어→한국어 8건과 한국어→일본어 8건을 번역합니다. 실제 번역, 참고 번역, 전체 응답 시간과 엔진이 제공한 토큰·시간 통계를 `benchmark-날짜.csv`에 저장합니다. 누락, 잘림, HTTP 오류가 있으면 실패 상태를 반환합니다. 참고 예시를 활용해 의미, 자연스러움, 말투를 직접 평가하세요.
- 개발 테스트: `node --test tests/core.test.mjs` (Node 22 환경). mock API를 사용하는 단위 테스트이며 번역 품질 시험이 아닙니다.
- `tests/browser_test.py`는 Chromium + Playwright + Xvfb 환경에서 로컬 모의 API를 사용한 개발용 통합 테스트입니다. 압축 해제 확장 프로그램 로드를 허용한 Chromium이 필요합니다.
- `python3 tests/browser_test.py --dom-only`는 헤드리스 Chromium에서 동시 표시, 새 게시글 감지, 링크 보존 및 원문 복원을 검증합니다.
- 0.1.2의 Linux 검증 범위는 공식 Windows ZIP의 다운로드·무결성·압축 해제와 설치 복구, Node 단위 테스트, Chromium DOM 테스트, 모의 API 번역 검증입니다. Chrome에 로드한 전체 통합, Windows 11 실제 실행, RX 5700 XT 오프로딩, 모델별 번역 품질·처리 속도·메모리 사용량은 실기기 검증 항목입니다.

### 1.0 출시 전 확인

- 깨끗한 Windows 11 환경에서 설치, Chrome 연결, 오프라인 재시작, Vulkan 오프로딩, CPU 전환을 확인합니다.
- 두 공식 GGUF로 한일 양방향 각 8건을 번역합니다. 같은 문장을 Chrome 번역과 비교해 의미·자연스러움·말투를 평가하고, 모델별 응답 시간·토큰 처리량·RAM·VRAM을 기록합니다.
- 페이지 전체·선택 영역·동시 표시·복원·새 게시글과 업데이트 이후의 회귀를 실제 Chrome에서 확인합니다.

## 외부 의존성 및 출처

- Tencent Hy-MT3 GGUF: Apache-2.0 (공식 모델 카드 및 LICENSE.txt 참고). https://huggingface.co/tencent/Hy-MT3-7B-GGUF / https://huggingface.co/tencent/Hy-MT3-1.8B-GGUF
- llama.cpp: MIT (공식 저장소의 라이선스 및 릴리스 내 고지 참고). https://github.com/ggml-org/llama.cpp
- Chrome MV3 API: https://developer.chrome.com/docs/extensions/reference/api/sidePanel

모델 카드의 문맥 및 스타일 지시 형식을 참고하여 KOTO의 양방향 프롬프트를 구성했습니다. 외부 모델이나 실행 파일을 이 ZIP에 재배포하지 않습니다.
