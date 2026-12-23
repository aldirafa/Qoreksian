# Grading engine and prompts

Code is in `src/features/grading/`: `prompts.ts`, `grade.ts`, `text-match.ts`, `feedback-style.ts`. Prompts and JSON field names are in Indonesian on purpose: they are what the model reads and what the teacher sees.

## Principles

- One AI call **per criterion**. Small models are more accurate when they focus on one criterion.
- Output is forced into a **JSON schema**; llama-server turns it into a grammar, so the result is always valid JSON.
- `temperature 0`, `seed 42`: stable results for the same input. With online AI, `seed` is not sent and Anthropic does not accept `temperature`, so results can differ slightly between runs.
- **The AI suggests, the teacher decides.** The app never decides the final grade.

## Reading a rubric

1. `documents.rs` extracts the text of the file. Tables are written one line per table row, for example:

   ```
   - Aspek: Isi | Skor 4: Lengkap dan tepat | Skor 3: ...
   ```

   Empty cells at the start of a row are filled from the row above (merged cells). The text is cut at 20,000 characters.

2. `EXTRACT_SYSTEM` + `RUBRIC_SCHEMA` ask the model to turn it into `{soal, kriteria[{nama, deskripsi, skorMaks, level[{nama, deskripsi, skorMin, skorMaks}]}]}`. A criterion's `nama` and a level's `deskripsi` must not be empty (`minLength: 1`); without that the model sometimes fills in empty strings.
3. `rubricFromDraft` cleans the result, for example dropping a criterion description that only repeats the name or a level description.
4. The teacher checks it in the editor.

A draft rubric from the question uses `DRAFT_SYSTEM` + `DRAFT_SCHEMA` (3–4 criteria, 4 levels, scores 4/3/2/1, short descriptions).

## Grading one criterion

**Prompt** (`gradePrompt`): the question, the criterion's name and description, then the levels from the lowest score up:

```
Level 1 "Kurang" (skor 1): ...
Level 2 "Cukup" (skor 2): ...
```

After the levels, when present:

- The teacher's **grading notes** for the criterion (`RubricCriterion.notes`), introduced as notes the model must follow.
- **Examples** (calibration; experimental and off by default: `Task.calibrate` must be `true`; `calibrationExamples` in `src/features/tasks/task.ts`): up to 2 other answers in the same task whose grade the teacher changed or marked as checked. Each example is cut to about 700 characters (`excerpt`) and wrapped in `<contoh>…</contoh>` with the teacher's level and score. Answers the teacher changed come first, then different levels.

Without notes and examples, the prompt is exactly the same as before these features.

The answer is wrapped in `<jawaban>…</jawaban>`, and the system prompt says its content is data, not instructions (against _prompt injection_).

**Schema** (`gradeSchema`), with a deliberate property order:

```json
{ "bukti": ["..."], "alasan": "...", "level": 3, "skor": 3, "saran": "..." }
```

The evidence (`bukti`) is written first, then the level is decided. The score is limited to the rubric's range.

**System prompt** (`gradeSystem`) asks for:

- `bukti` (evidence): quotes in order, word for word, at most one sentence each, never joining sentences.
- `alasan` (reason): for the teacher, refers to "siswa" (the student), without repeating the quotes.
- `saran` (suggestion): addressed to the student, with the form of address the teacher chose.

**Feedback style** (`feedback-style.ts`) sets the length instructions and the schema limits:

| Style           | `alasan`    | `bukti`                 | `saran`     | maxTokens |
| --------------- | ----------- | ----------------------- | ----------- | --------- |
| Ringkas (short) | ≤ 300 chars | ≤ 2 quotes, ≤ 240 chars | ≤ 200 chars | 350       |
| Lengkap (full)  | free        | ≤ 4 quotes, ≤ 300 chars | free        | 900       |

## After the AI answers (`grade.ts`)

- The **level** is clamped to 1..number of levels, the **score** to that level's range (`clampScore`).
- **Text cut by schema limits**: an unfinished sentence is dropped (`wholeSentences`).
- **Evidence check** (`checkEvidence`, `findQuote`): each quote is searched in the answer after normalising (lower case, spaces, punctuation). A quote with "..." must match all its parts in order. If not found, it is tried again without the last word (often cut off). Quotes still not found are marked "perlu dicek" (needs checking).
- **Keywords** (`findKeyword`): whole-word search, ignoring case. No AI.
- **Consistency check**: the criterion is graded again with `temperature 0.7`, `seed 7`. If the level differs, the criterion is flagged.
- If one criterion fails (unusable JSON), that criterion is marked as an error; the others still run.

## Feedback-only mode

`feedbackSystem` + `feedbackSchema`: `{kekuatan[], kekurangan[], bukti[], saran}` (strengths, weaknesses, evidence, suggestion) with no level or score.

## Reading handwriting (`src/features/tasks/transcribe.ts`)

- Photos and scanned PDF pages are turned into JPEG in the frontend (`pages.ts`: canvas, PDFs through `pdfjs-dist`), stored with the longest side at 2000 px in `pages/<task id>/` (`pages.rs`), and sent to the model with the longest side at 1280 px (`PAGE_MAX_SIDE`). Ringan reads 1280 px images twice as fast as 1754 px with no difference on the test data.
- One call per page (`transcribePrompt`): copy word for word, **keep spelling mistakes**, one paragraph per line, ignore crossed-out and printed text, `[?]` for unreadable words. No JSON schema; the reply is cleaned (`cleanTranscript`) and pages are joined (`joinPages`).
- Student status: `pages` present and no `transcript` → **belum dibaca** (not read); `transcript: "read"` → **cek transkrip** (check transcript); `transcript: "checked"` → can be graded. The queue (`queue.tsx`) reads unread students first, then grades those that are ready.
- Models tend to correct students' spelling even when told not to. The transcript check screen reminds the teacher. Benchmark: `eval/transcribe.ts` (see `eval/README.md`).

## Online AI (`src/features/ai/`)

Every AI call goes through `chat(use, request, onDelta)` in `client.ts`; `use` is `"read"` (reading photos) or `"grade"` (grading, feedback, reading and drafting rubrics). The speed test always uses the local engine.

- `usesOnline(settings, use)`: online only when the mode is not `local`, the teacher has consented for that service with enough scope (`read` covers only the reading mode; `all` covers both), and the mode is `all` or `use === "read"`.
- `setLocalOnly(true)` is used by the queue for **Lanjutkan dengan AI lokal** (carry on with local AI): one queue run uses the local engine without changing the settings.
- Online model id: `online:<service>:<model>`. Used in `run.modelId`, time estimates (`speedKey`) and result labels.
- `buildRequest` builds the request for each service from the same `ChatRequest`:
  - **Anthropic**: `output_config.format` JSON schema (tightened by `strictSchema`: `additionalProperties: false`, unsupported keywords removed) and `effort` (`low` for reading, `medium` for grading). No `temperature`, which the API version in use rejects. Server-side fallback on refusals (`fallbacks: "default"`).
  - **Gemini**: `responseJsonSchema`, `temperature: 0`.
  - **OpenRouter / OpenAI-compatible**: strict `response_format` `json_schema`, `temperature: 0`, `max_tokens`.
- `replyText` reads the reply and flags truncation; an empty or truncated reply becomes a `BadAnswerError`, as with the local engine. Other failures become an `AiError` with a code (`network`, `auth`, `rateLimit`, `refusal`, …), translated in `onlineAi.error.*`. An `AiError` pauses the queue.
- Online replies are not streamed; `onDelta` is called once with the whole content.

## Testing prompts

Always test prompt changes with the **Ringan** model (the weakest) on several kinds of rubric: Word tables, Excel with merged cells, score ranges, PDF. Unit tests in `grade.test.ts` use a mocked `@/lib/api` to check prompts, schemas, score clamping and the evidence check.

For accuracy against teachers, use the benchmark in `eval/` (see `eval/README.md`): `--notes` and `--examples` measure grading notes and calibration. Results are in `eval/RESULTS.md`.

Speed measurements are in `docs/PLAN.md` §4 and §7.
