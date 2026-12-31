# Agentic Coding Local Chat (한국어 도움말)

**언어:** [English (README.md)](README.md) | 한국어

OpenAI 호환 로컬 서버(llama.cpp / vLLM)에 연결해 사용하는 VS Code 코딩 채팅 확장입니다. `Agent` 모드 도구 호출, 작업 로그 자동 저장, 라운드 제한 및 멈춤 방지 기능을 제공합니다.

## 주요 기능

- **사이드바 채팅**: OpenAI 호환 로컬 서버 연결 (기본값: Ollama `http://127.0.0.1:11434/v1`; LM Studio, vLLM, llama.cpp 지원)
- **3가지 모드**: `Ask`(질문/설명), `Design`(설계), `Agent`(도구 실행 및 파일 수정)
- **Agent 도구 호출**: 파일 읽기/쓰기/수정, 폴더 탐색, grep/glob, 진단 오류 조회, 터미널 실행, 웹 검색/조회, 작업기록 저장(`record_task`)
- **Muse-Glimmer 호환**: 별도 설정이 없으면 `temperature: 1.0`, `reasoning_effort: "medium"` 자동 적용 및 `<atem:function_calls>` 형식 복구 지원
- **Electron 통신 안정화**: VS Code Extension Host 환경에서 `fetch` 정체를 피하기 위해 `node:http` / `node:https`(`Connection: close`) 사용
- **라운드 제한 설정**: `agenticCoding.maxTaskRounds` (기본값 **`30`**, 범위 `5 ~ 100`)
- **루프 및 멈춤 방지**:
  - 동일한 도구 호출이 3회 연속 반복되면 오류와 함께 자동 중단
  - 빨간 정지(`■`) 버튼 클릭 시 실행 중인 `run_terminal` 자식 프로세스 트리까지 종료(`taskkill /T /F`)
  - 터미널 명령은 기본 2분(`120000ms`) 타임아웃 적용 (`timeout_ms`로 재정의 가능)
- **실시간/중단 작업 로그**: 항목당 **2,500자** 상한으로 `AgentLogs/YYYY-MM-DD_실시간_작업로그.md`에 누적 저장하며, 라운드 제한·타임아웃·오류로 중단되면 `AgentLogs/YYYY-MM-DD_중단기록_HHMMSS.md`를 자동 생성

## 설치 방법

1. `agentic-coding-local-chat-0.0.2.vsix`를 준비합니다.
2. VS Code 명령 팔레트(`Ctrl+Shift+P`) → **`Extensions: Install from VSIX...`**로 설치합니다.
3. **`Developer: Reload Window`**로 창을 다시 로드합니다.
4. 사이드바 아이콘 또는 **`Agentic Coding: Focus Chat`** 명령으로 채팅창을 엽니다.

## 로컬 모델 서버 연결 방법

OpenAI 호환 `/v1` 주소를 제공하는 로컬 서버라면 모두 연결할 수 있습니다. VS Code 설정(`Ctrl+,`) 또는 `settings.json`에서 `agenticCoding.baseUrl`을 지정하고, `agenticCoding.model`은 비워 두면(`""`) 실행 중인 모델을 자동으로 감지합니다.

| 서버 | `agenticCoding.baseUrl` | 설정 방법 |
| --- | --- | --- |
| **Ollama** (기본값) | `http://127.0.0.1:11434/v1` | `ollama serve` 실행 후 모델 다운로드 (예: `ollama pull qwen2.5-coder:7b`) |
| **LM Studio** | `http://127.0.0.1:1234/v1` | 모델 로드 후 Developer(로컬 서버) 탭에서 **Start Server** 클릭 |
| **vLLM / llama.cpp** | `http://127.0.0.1:8038/v1` (또는 실행 포트) | 서버 실행 시 `--port` 옵션과 동일한 포트 입력 |

`settings.json` 예시 (Ollama):

```json
{
  "agenticCoding.baseUrl": "http://127.0.0.1:11434/v1",
  "agenticCoding.model": ""
}
```

`settings.json` 예시 (LM Studio):

```json
{
  "agenticCoding.baseUrl": "http://127.0.0.1:1234/v1",
  "agenticCoding.model": ""
}
```

## 주요 설정

| 설정 키 | 기본값 | 설명 |
| --- | --- | --- |
| `agenticCoding.baseUrl` | `http://127.0.0.1:11434/v1` | 로컬 API 서버 주소 |
| `agenticCoding.model` | `""` | 모델 ID (빈 값이면 실행 중인 모델 자동 감지) |
| `agenticCoding.maxTaskRounds` | `30` | 단일 작업당 최대 도구 호출 라운드 (`5 ~ 100`) |
| `agenticCoding.maxTokens` | `16384` | 최대 출력 토큰 수 |
| `agenticCoding.maxAutoContinuations` | `3` | 출력 길이 제한 시 자동 이어쓰기 횟수 (`0 ~ 20`) |
| `agenticCoding.requestTimeoutMs` | `300000` | 스트림 응답 대기 타임아웃(ms) |
| `agenticCoding.includeWorkspaceSnapshot` | `true` | 프로젝트 구조 및 최신 `작업기록/` 파일명 3개 참고 포함 |
| `agenticCoding.enableOperationLog` | `true` | `operations.jsonl` 로그 기록 여부 |
| `agenticCoding.enableWorkspaceRag` | `false` | 임베딩 기반 워크스페이스 RAG 사용 여부 |

## 사용 팁

- **과거 기록 없이 새 작업 시작**: 상단 **`New chat`** 버튼을 누르면 `chatHistory`가 즉시 초기화됩니다.
- **이전 작업 이어서 진행**: 재실행 후 `"작업기록 폴더의 최신 기록 읽고 이어서 작업해줘"`처럼 요청하면 모델이 기록 파일을 읽고 이어갑니다.
- **인사말 테스트 주의**: `안녕`, `hi`, `hello` 같은 인사말은 GPU(모델 서버)를 호출하지 않고 로컬 안내 문구만 반환합니다. 실제 테스트는 `"1+1은?"` 또는 `"src 폴더 목록 확인해줘"`로 보내세요.

## 테스트 완료 모델

- **Muse-Glimmer-1.5-30B-NVFP4** (`start_muse_glimmer_1.5_30b_nvfp4`, vLLM, `http://127.0.0.1:8038/v1`): 모델 조회, `/tokenize` 컨텍스트 측정, 스트리밍 응답, `tool_choice: "required"` 도구 호출 및 다중 라운드 Agent 코딩 작업(`run_terminal`, `write_file` 등) 정상 동작 확인.
- **Muse-Glimmer-30B-UD-Q8_K_XL** (llama.cpp, `http://127.0.0.1:8038/v1`): 모델 조회, `/props` 컨텍스트/비전 감지 및 스트리밍 응답 정상 동작 확인.

## 개발 및 검증

```powershell
npm ci
npm run check   # 코드 규칙 검사 + ESLint + 단위 테스트
npm run deploy  # 검사 + 확장 폴더 동기화 + VSIX 패키징
```

## 저장 위치

- **실행 메타 로그**: `<VS Code globalStorage>\plain-local.agentic-coding-local-chat\operations.jsonl`
- **실시간/중단 작업 로그**: `<워크스페이스>\AgentLogs\`
- **완료 작업 기록 (`record_task`)**: `<워크스페이스>\작업기록\YYYY-MM-DD_<제목>.md`
- **현재 대화 내역**: VS Code `workspaceState.chatHistory` (`New chat` 클릭 시 초기화)
