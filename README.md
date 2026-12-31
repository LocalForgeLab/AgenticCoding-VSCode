# Agentic Coding Local Chat

**Language:** English | [한국어 도움말 (README.ko.md)](README.ko.md)

A VS Code extension for local-model coding chat powered by OpenAI-compatible APIs (llama.cpp / vLLM) with Agent-mode tool calling, work logging, and bounded execution loops.

## Features

- **Sidebar chat** connected to any OpenAI-compatible local server (default: `http://127.0.0.1:11434/v1` for Ollama; also supports LM Studio, vLLM, and llama.cpp).
- **Modes**: `Ask`, `Design`, and `Agent`.
- **Agent-mode tool calling**: file read/write/edit, directory listing, grep/glob, diagnostics, terminal execution, web search/fetch, and task recording.
- **Muse-Glimmer compatibility**: automatic `temperature: 1.0`, `reasoning_effort: "medium"`, and `<atem:function_calls>` format recovery support.
- **Electron transport stability**: uses `node:http` / `node:https` (`Connection: close`) inside VS Code Extension Host to prevent Electron `fetch` hangs on localhost.
- **Configurable round limit**: `agenticCoding.maxTaskRounds` (default `30`, range `5–100`).
- **Loop & hang protection**:
  - Three consecutive identical tool calls stop the task with an explicit error.
  - Stopping generation terminates active `run_terminal` child process trees (`taskkill /T /F` on Windows).
  - Terminal commands default to a 2-minute timeout (`timeout_ms` override supported).
- **Real-time & interrupted work logs**: saves capped entries (`2,500` chars per entry) to `AgentLogs/YYYY-MM-DD_실시간_작업로그.md` and auto-saves interrupted Agent tasks to `AgentLogs/YYYY-MM-DD_중단기록_HHMMSS.md`.

## Installation

1. Build or download `agentic-coding-local-chat-0.0.2.vsix`.
2. In VS Code, run **Extensions: Install from VSIX...** from the Command Palette.
3. Reload VS Code (`Developer: Reload Window`).
4. Open **Agentic Coding: Focus Chat** from the Command Palette or sidebar icon.

## Connecting Local Model Servers

This extension connects to any OpenAI-compatible `/v1` endpoint. Set `agenticCoding.baseUrl` in VS Code Settings (`Ctrl+,`) or `settings.json`. Leaving `agenticCoding.model` empty (`""`) auto-detects the active model on the server.

| Server | `agenticCoding.baseUrl` | Notes |
| --- | --- | --- |
| **Ollama** (default) | `http://127.0.0.1:11434/v1` | Run `ollama serve` and pull a model (e.g. `ollama pull qwen2.5-coder:7b`) |
| **LM Studio** | `http://127.0.0.1:1234/v1` | Load a model and start the Local Server in the Developer tab |
| **vLLM / llama.cpp** | `http://127.0.0.1:8038/v1` (or your `--port`) | Match the `--port` flag used when launching the server |

Example `settings.json` (Ollama):

```json
{
  "agenticCoding.baseUrl": "http://127.0.0.1:11434/v1",
  "agenticCoding.model": ""
}
```

Example `settings.json` (LM Studio):

```json
{
  "agenticCoding.baseUrl": "http://127.0.0.1:1234/v1",
  "agenticCoding.model": ""
}
```

## Key Settings

| Setting | Default | Description |
| --- | --- | --- |
| `agenticCoding.baseUrl` | `http://127.0.0.1:11434/v1` | OpenAI-compatible server base URL |
| `agenticCoding.model` | `""` | Model ID (empty auto-detects active model) |
| `agenticCoding.maxTaskRounds` | `30` | Maximum Agent tool-calling rounds per task (`5–100`) |
| `agenticCoding.maxTokens` | `16384` | Maximum response tokens |
| `agenticCoding.maxAutoContinuations` | `3` | Automatic continuations on output token limit (`0–20`) |
| `agenticCoding.requestTimeoutMs` | `300000` | Stream idle timeout in milliseconds |
| `agenticCoding.includeWorkspaceSnapshot` | `true` | Include project structure & recent `작업기록/` filenames |
| `agenticCoding.enableOperationLog` | `true` | Append metadata logs to `operations.jsonl` |
| `agenticCoding.enableWorkspaceRag` | `false` | Optional embeddings-based workspace RAG |

## Usage Tips

- **Start a clean task**: Click **New chat** to clear `chatHistory`.
- **Continue previous work**: Ask the model to read the latest record (e.g. `"Read the latest work log and continue"`).
- **Greetings**: Messages like `hi` / `hello` / `안녕` trigger a local intake prompt without calling the GPU server; send a concrete task or question to invoke the model.

## Tested Model Setup

- **Muse-Glimmer-1.5-30B-NVFP4** (`start_muse_glimmer_1.5_30b_nvfp4`, vLLM on `http://127.0.0.1:8038/v1`): verified model discovery, `/tokenize` context sizing, streaming chat responses, `tool_choice: "required"` tool calls, and multi-round Agent-mode tool execution (`run_terminal`, `write_file`, etc.).
- **Muse-Glimmer-30B-UD-Q8_K_XL** (llama.cpp on `http://127.0.0.1:8038/v1`): verified model discovery, `/props` context/vision detection, and streaming responses.

## Development & Verification

```bash
npm ci
npm run check   # code rules + eslint + unit tests
npm run deploy  # check + sync extension folders + package VSIX
```

## Storage Locations

- **Operation log**: `<VS Code globalStorage>/plain-local.agentic-coding-local-chat/operations.jsonl`
- **Work logs (real-time & interrupted)**: `<workspace>/AgentLogs/` (in this repository, configure `auto-record.js` as needed)
- **Manual task records (`record_task`)**: `<workspace>/작업기록/YYYY-MM-DD_<title>.md`
- **Current chat history**: VS Code `workspaceState.chatHistory` (cleared on **New chat**)

## License

Local extension scaffold — check upstream dependencies before redistribution.
