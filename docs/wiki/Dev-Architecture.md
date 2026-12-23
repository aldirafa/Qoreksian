# Architecture

```
┌──────────────────────── Qoreksian (Tauri 2) ────────────────────────┐
│  Frontend: React 19 + TypeScript + Tailwind v4 + shadcn/ui          │
│    features/*        → pages, prompts, schemas, evidence checks     │
│    lib/api.ts        → invoke() of Rust commands                    │
│                         │                                           │
│  Rust backend: models, engine, llm, ai, documents, store, export    │
│        │ HTTP 127.0.0.1 + random API key        │ HTTPS (optional)  │
│        ▼                                        ▼                   │
│  llama-server (sidecar, llama.cpp)      online AI service           │
│  ← .gguf model in the data folder       (teacher's own API key)     │
└─────────────────────────────────────────────────────────────────────┘
```

The frontend **never** talks to llama-server or an online AI service directly. Everything goes through Rust commands; streaming uses a Tauri Channel.

The optional online AI also goes through Rust: `ai.rs` reads the API key from the system keychain, adds it to the request and sends it to the service. The key never reaches the webview.

## Frontend (`src/`)

| Folder                | Contents                                                                                                                                                                                                                                                                            |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `features/home`       | Home page                                                                                                                                                                                                                                                                           |
| `features/onboarding` | First-run guide                                                                                                                                                                                                                                                                     |
| `features/models`     | Model AI page and the engine card                                                                                                                                                                                                                                                   |
| `features/benchmark`  | Speed test                                                                                                                                                                                                                                                                          |
| `features/grading`    | Grading one answer: `rubric.ts` (rubric types and validation), `prompts.ts` (prompts and JSON schemas), `grade.ts` (grading flow), `text-match.ts` (quote and keyword checks), `session.tsx` (page state), `export.ts` (copy and Excel), UI components                              |
| `features/tasks`      | Grading a class: tasks and class lists, imports (Excel/CSV, files per student, photos), `queue.tsx` (the grading queue), `transcribe.ts` (reading handwriting), review screens, recap and PDF export                                                                                |
| `features/ai`         | Optional online AI: `providers.ts` (request format per service, `strictSchema`, reading replies, `AiError`), `settings.ts` (mode, service, consent; localStorage `qoreksian.onlineAi`), `client.ts` (`chat(use, …)` picks local or online), `use-ai-ready.ts`, `online-ai-card.tsx` |
| `features/update`     | Automatic updates: `update.ts` (check, download, install), the banner, and the "check for updates" button                                                                                                                                                                           |
| `lib`                 | `api.ts` (command wrappers), `ai-lock.ts` (who is using the AI), `preferences.ts` (settings in localStorage), `app-state.tsx`, `errors.ts`, `theme.tsx`                                                                                                                             |
| `i18n/locales`        | UI text, `id.json` and `en.json`                                                                                                                                                                                                                                                    |
| `components/ui`       | shadcn/ui components                                                                                                                                                                                                                                                                |

## Backend (`src-tauri/src/`)

| File            | Contents                                                          |
| --------------- | ----------------------------------------------------------------- |
| `catalog.rs`    | Model list: Hugging Face URL, revision, size, SHA-256             |
| `models.rs`     | Download (resumable), import from a USB drive, verification       |
| `hardware.rs`   | Detects RAM, CPU and GPU, and recommends a model                  |
| `engine.rs`     | Starts and stops llama-server, GPU check, memory                  |
| `llm.rs`        | Forwards chats to llama-server (streaming, JSON schema, cancel)   |
| `ai.rs`         | Online AI: keys in the keychain, sends requests, cancel           |
| `documents.rs`  | Extracts text from docx, xlsx/xls/ods, pdf, txt                   |
| `sheets.rs`     | Reads rows of student answers from Excel/CSV                      |
| `store.rs`      | Stores rubrics, tasks and class lists as JSON                     |
| `pages.rs`      | Stores photos and scanned pages of answers per task (JPEG)        |
| `export.rs`     | Writes Excel and PDF files                                        |
| `keep_awake.rs` | Keeps the laptop awake while the queue runs                       |
| `error.rs`      | Error kinds sent to the frontend                                  |
| `lib.rs`        | Command list, plugins (dialog, opener, process, updater) and init |

Commands: `app_info`, `hardware_info`, `models_list`, `models_dir`, `model_download`, `model_import`, `transfer_cancel`, `model_delete`, `engine_start`, `engine_stop`, `engine_status`, `engine_log`, `engine_available`, `llm_chat`, `llm_cancel`, `document_text`, `rubrics_list`, `rubric_save`, `rubric_delete`, `tasks_list`, `task_save`, `task_delete`, `classes_list`, `class_save`, `class_delete`, `sheet_rows`, `keep_awake`, `export_xlsx`, `save_pdf`, `page_save`, `page_load`, `pages_prune`, `picked_file`, `ai_key_status`, `ai_key_save`, `ai_key_delete`, `ai_send`, `ai_cancel`.

`ai_send` only accepts URLs of the chosen service (Gemini, OpenRouter, Anthropic), or for OpenAI-compatible servers: `https://`, or `http://` to `localhost`/`127.0.0.1`/`::1`. The headers the frontend may add are limited (`anthropic-version`, `anthropic-beta`, `http-referer`, `x-title`). The keychain uses the `keyring` crate (service `id.qoreksian.app`); on Linux it needs Secret Service (GNOME Keyring/KWallet), and CI installs `libdbus-1-dev`.

`save_pdf` and `page_save` take raw bytes (not a JSON array) with the path or id in a header; `page_load` and `picked_file` return raw bytes (`tauri::ipc::Response`).

## AI engine (llama-server)

- Bundled as a Tauri resource: Vulkan for Windows and Linux, Metal for Mac (arm64).
- Started with `--host 127.0.0.1`, a random port, a random API key (through the environment), `--offline`, `--reasoning off`, `--parallel 1`, `--ctx-size 8192`.
- Stops with the app. If the app crashes: on Linux the server stops at once (PDEATHSIG); on Windows and Mac an orphaned server is stopped the next time the app opens (PID file).
- **GPU check:** after loading on the GPU, the model is asked to copy one sentence from a sample essay. If it gets it wrong, Automatic mode reloads on the CPU. The result is saved in `gpu-checks.json` per GPU and model.
- **Safety net:** if GPU output repeats the same character 12 or more times in a row ("GGGG…") or the server fails mid-stream, the answer is discarded and the app moves to the CPU.
- **Memory** shown: Linux `RssAnon`, Windows `PrivateUsage`, Mac RSS; at least the size of the model file.

## Data on the teacher's laptop

Everything is in the app data folder (`id.qoreksian.app`):

```
models/<id>/        .gguf model files
rubrics/<id>.json   saved rubrics
tasks/<id>.json     class tasks (answers, grades, teacher's edits)
classes/<id>.json   saved class lists (names and student numbers)
pages/<task id>/    photos and scanned pages of handwritten answers
gpu-checks.json     GPU check results
llama-server.pid    PID of the running server
```

UI settings (language, theme, feedback style, online AI settings, etc.) are stored in the webview's localStorage. Online AI keys are in the system keychain, never in these files.

**Do not change the identifier `id.qoreksian.app`** after a release: it decides where data and models are stored, and the updater uses it to find the installed app.
