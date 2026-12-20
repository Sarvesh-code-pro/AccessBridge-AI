# AccessBridge AI 3.0 — Universal Multi-File Agentic Accessibility Platform

**ATLAS Hackathon • Track TC3 – Accessible Everything**

AccessBridge AI 3.0 is a privacy-first, local-first, **multi-file agentic digital accessibility platform** that enables people with visual impairments, hearing impairments, dyslexia, or motor challenges to independently understand, transform, audit, and study multi-modal digital materials across **English (`en`), Hindi (`hi` — हिन्दी), and Marathi (`mr` — मराठी)**—with **zero mandatory paid APIs**, **zero mandatory authentication**, and **zero backend server required**.

---

## Flagship Innovation: Universal Accessibility Transformation Engine

Open **Bridge Agent (`Alt+1`) → Multi-File Learning Package** to drop up to **12 files** (PDF, scanned PDF, DOCX, PNG/JPG/screenshot, audio, video, VTT/SRT subtitles, HTML, or TXT; guardrails: 25 MB/file, 60 MB total) and issue one natural-language goal such as:

> *"Transform all these materials into an accessible learning package, explain the important concepts, generate revision questions and read the summary aloud."*

The orchestrator (`src/agent/multiFileOrchestrator.ts`) automatically executes 6 visible, fault-isolated phases:
1. **Classify & Validate Files** — detects file types, enforces memory guardrails, skips unsupported/empty files cleanly.
2. **Extract Text & Docs (Parallel, concurrency 2)** — PDF.js (with automatic scanned-PDF detection), Mammoth DOCX, VTT/SRT parser, HTML text stripper, TXT reader.
3. **OCR, Vision & Media (Serialized for RAM safety)** — Tesseract.js v5 (2× upscaling, gentle S-curve contrast, dual-pass dark invert, EN/HI/MR Unicode-safe `ocrCleanup`), local `vit-gpt2` Vision AI + Canvas CV (or consented Gemini), optional `yolos-tiny` object detection, and 16 kHz mono resampling + `whisper-tiny` ONNX transcription.
4. **Cross-Document Synthesis & Quiz** — consolidates text with source attribution, detects **duplicate/overlapping content** (4-word shingle Jaccard similarity), clusters **cross-file topics**, generates readability-scored summaries, **revision flashcards**, and **source-grounded practice questions (`[fileName • ¶N]`)**.
5. **Semantic Collection Index (IndexedDB v2)** — chunks passages into `accessbridge_vectors_v1` (stores: `collections`, `docs`, `chunks`) using `Xenova/multilingual-e5-small` (`"passage: "` / `"query: "` prefixes, L2-normalized vectors) with instant offline **lexical fallback** when unavailable.
6. **Accessible Learning Package + `axe-core` Audit** — generates semantic HTML5, plain text, and a standards-compliant **PKZIP `.zip` archive** (`src/utils/zipBuilder.ts`, zero npm deps), audits the generated HTML inside an **opaque-origin sandboxed iframe with random-nonce CSP**, and embeds the real `axe-core` report back into the package.

---

## Navigation Structure (`Core Studios` & `Smart Tools`)

- **Core Studios**
  - `Alt+1` **Bridge Agent *(Flagship)*** — **Multi-File Learning Package** + **Single-File Workflow** across **16 allowlisted tools** + optional Gemini function calling
  - `Alt+2` **Workspace** — Smart content router (**21** file-picker `accept` / **30** classifier-recognized extensions), Paste & Read, System Readiness & Pre-Cache Dashboard
  - `Alt+3` **Camera Assist** — Webcam / mobile rear camera scene summary, dual-pass OCR & **YOLOS-tiny object detection** (*safety-disclaimed aid only*)
  - `Alt+4` **Live Captions** — Real-time Web Speech API (`en-IN`/`hi-IN`/`mr-IN`), audio meter, `A−/A+`, Full-Stage mode & topic chips
  - `Alt+5` **Text-to-Speech** — Speech Synthesis studio, synced sentence highlight, sticky playback bar & Chromium reliability hardening
- **Smart Tools**
  - `Alt+6` **Image Descriptions** — `vit-gpt2` ONNX + Canvas CV + dual-pass dark OCR + optional Gemini API
  - `Alt+7` **OCR Scanner** — `tesseract.js` v5 WASM (`eng`/`hin`/`mar`), 2× upscaling, noise filtering & multi-page append mode
  - `Alt+8` **Document Reader** — `pdfjs-dist` + `mammoth` DOCX, scanned-PDF OCR fallback, Smart NLP summary, **Hybrid Semantic RAG**, **Ask Your Document** & Devanagari-safe Bionic Focus
  - `Alt+9` **Video Captions** — 16 kHz Web Audio resampling + **Whisper Tiny** ONNX, VTT/SRT import/export, `<track key>` live reload & Live Mic Narration fallback
  - `Alt+0` **HTML Auditor** — Industry-standard **`axe-core`** running in an **opaque-origin sandboxed iframe with random-nonce CSP**

---

## Bridge Agent Allowlisted Tool Registry (`16` Tools — Zero Arbitrary Code Execution)

Defined in `src/agent/toolRegistry.ts`:
- Original 14: `inspect_file`, `extract_document`, `run_ocr`, `describe_image`, `detect_objects`, `transcribe_media`, `summarize_text`, `retrieve_and_answer`, `generate_quiz`, `export_accessible_html`, `export_subtitles`, `audit_html_export`, `read_aloud`, `apply_accessibility_setting`.
- Added for multi-file orchestration: `index_collection`, `build_learning_package`.

Every Gemini function call is strictly checked via `isAllowlistedTool()`, capped at 5 steps, and gated behind human-in-the-loop confirmation.

---

## AI Model & Dependency Inventory

| Capability | Model / Library | Observed / Approx. Size | Runtime | Cached Locally? |
|---|---|---|---|---|
| Image Captioning | `Xenova/vit-gpt2-image-captioning` (`@xenova/transformers` v2) | `~151 MB` (observed cold) | Web Worker (WASM/CPU) | Yes (Browser Cache API) |
| Audio/Video Transcription | `Xenova/whisper-tiny` (`@xenova/transformers` v2) | `~75 MB` (approx. ONNX) | Web Worker (WASM/CPU) | Yes |
| Multilingual Embeddings | `Xenova/multilingual-e5-small` (`@xenova/transformers` v2) | **`112.8 MB`** quantized ONNX (observed) | Web Worker (WASM/CPU) | Yes + **IndexedDB v2** |
| Camera Object Detection | `Xenova/yolos-tiny` (`@xenova/transformers` v2) | `~28 MB` (approx. ONNX) | Web Worker (WASM/CPU) | Yes |
| Multilingual OCR | `tesseract.js` v5 (`eng`, `hin`, `mar`) | `2–15 MB` / lang | WASM | Yes |
| PDF & DOCX Parsing | `pdfjs-dist` v4, `mammoth` v1.8 | Bundled JS (lazy) | Browser | Yes |
| HTML Accessibility Audit | `axe-core` v4.10 (`axe.min.js?raw`) | `148.8 kB` gzip (lazy) | Opaque-origin sandboxed iframe | Yes |
| ZIP Learning Package | Pure-TS PKZIP builder (`src/utils/zipBuilder.ts`) | `0` external deps | Browser (UTF-8, CRC-32) | Yes |
| Optional Cloud Upgrade | Google Gemini API (`gemini-2.0-flash` / `2.5-flash`) | `0 MB` | External HTTPS (user key) | Memory / opt-in `sessionStorage` only |

> **WebGPU Honesty Note:** System Readiness probes `navigator.gpu?.requestAdapter()` while honestly displaying **`Active: WASM / CPU`** because `@xenova/transformers` v2 executes on WASM/CPU.

---

## Quick Start & Local Development

```bash
npm install
npm run dev      # Dev server
npm run typecheck # TypeScript check
npm run build    # Typecheck + production bundle into dist/
npm run preview  # Serve built app locally (http://127.0.0.1:4173)
```

On Windows, double-click **`start-app.bat`**.

## Running Reproducible Unit Tests (`21 / 21`)

All four unit test suites live in [`tests/`](tests/) with portable relative imports (bundled with `esbuild`, which ships with Vite):

```bash
npx esbuild tests/run-unit-tests.ts --bundle --platform=node --outfile=tmp/run-unit-tests.cjs && node tmp/run-unit-tests.cjs
npx esbuild tests/test-ocr-cleanup.ts --bundle --platform=node --outfile=tmp/test-ocr-cleanup.cjs && node tmp/test-ocr-cleanup.cjs
npx esbuild tests/test-v2-agentic.ts --bundle --platform=node --outfile=tmp/test-v2-agentic.cjs && node tmp/test-v2-agentic.cjs
npx esbuild tests/test-v3-multifile.ts --bundle --platform=node --outfile=tmp/test-v3-multifile.cjs && node tmp/test-v3-multifile.cjs
```

*(On Windows PowerShell 5.1, replace `&&` with `;`.)*

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — System diagram, 16-tool allowlist, multi-file queues, security & privacy controls
- [`docs/VERIFICATION.md`](docs/VERIFICATION.md) — Model sizes, licenses, feature verification matrix, manual hardware checklist, honest limitations
- [`docs/DEMO_AND_SUBMISSION.md`](docs/DEMO_AND_SUBMISSION.md) — Concise project description, 3-minute demo script, judge Q&A

## Deployment (Vercel Static HTTPS)

`vercel.json` is pre-configured for zero-config static Vite deployment (`npm run build` → `dist/`) with SPA fallback rewrites, `Permissions-Policy: camera=(self), microphone=(self)`, and `Cache-Control: no-cache` on `/sw.js`. No environment variables or backend servers are required.

---

## Feature Verification Matrix

| Feature | Status | Verified Evidence |
|---|---|---|
| TypeScript & Code-Split Build | **Passed** | `2,068` modules, `0` errors; initial `index` **45.34 kB gzip** (`BridgeAgentPage` lazy chunk **32.39 kB gzip**) |
| Unit Tests (v1 + OCR + v2 16-tool + v3 Multi-File) | **Passed** | **21 / 21** tests (`8` core + `1` OCR cleanup + `6` v2 + `6` v3) |
| **Multi-File 4-File Demo Pack Pipeline** | **Passed** | PDF (`392ms`) + PNG `vit-gpt2` & OCR (`5084ms` cached / `166s` cold) + VTT (`38ms`) + TXT (`4ms`) → **10 topics, 8 flashcards, 10 quiz Qs** (`6/6` phases done) |
| **Generated Learning Package `axe-core` Audit** | **Passed** | **`0` violations** (`Critical: 0, Serious: 0, Moderate: 0, Minor: 0`), **`37` passed rules**, **`0` manual review** |
| **Real `multilingual-e5-small` Embeddings & RAG** | **Passed** | Downloaded `112.8 MB` quantized ONNX; `"deaf learners"` scored `captions.txt` **`0.911 (sem: 0.873, lex: 1)`** & `good.txt` **`0.572 (sem: 0.817, lex: 0)`** |
| **Fault Isolation (`good.txt`, `corrupt.pdf`, `unsupported.xyz`)** | **Passed** | `good.txt` `done` (`30ms`, built audited package `0` violations / `37` passed rules), `corrupt.pdf` `failed` (`Invalid PDF structure.`), `unsupported.xyz` `skipped` |
| **Out-of-Scope Lexical Query Refusal** | **Passed** | `"quantum black hole"` returned honest `"Insufficient information found"` (`0` passage cards) |
| **IndexedDB v2 Collection Manager** | **Passed** | `Load`, `Delete`, and `Delete All Collections` verified (`0` remaining) |
| **Multi-File ↔ Single-File Tab Persistence** | **Passed** | Queue, timeline, and generated package remain intact after tab switch |
| **Windows PKZIP Extraction (`Expand-Archive`)** | **Passed** | Extracted `index.html`, `manifest.json`, and `sources/01-notes.txt` with exact UTF-8 Devanagari (`कॅम्पस सूचना पोस्टर`) |
| **Offline Shell Cache (`sw.js` v3)** | **Partially Working** | `SW: Active`, `Offline Cache (11 shell)`; SpeechRecognition requires vendor internet; ONNX models require one initial download |
| **Camera Assist (`Detect Objects` + box scale fix)** | **Partially Working** | `Detect Objects` visible; `0..1` → `0..100%` box scaling fixed; physical webcam requires manual test |
| **Mobile Responsiveness (`390×844`)** | **Passed** | Zero horizontal overflow (`body 381.3px`, `main 357.3px`) |
| **Vercel / GitHub Readiness** | **Passed** | Added `.gitignore` & `vercel.json` (SPA rewrite + security headers); `0` hardcoded secrets; permissive licenses |
| Theme Contrast Audit (28 pairs) | **Passed** | All 7 pairs × 4 themes ≥ 4.5:1 AA |
| EN / HI / MR Key Parity | **Passed** | `188 / 188` keys matched (`0` missing) |
| Console & Network Health | **Passed** | `0` JS/React console errors, `0` HTTP 4xx/5xx failures |
| **Physical Camera / Mic / Audible TTS / Real Spoken Whisper / 200% Zoom / NVDA / Airplane Mode** | **Manual Testing Required** | Test on presentation laptop in Chrome/Edge |

---

## Remaining Limitations & Honest Disclosures
- **No offline translation claimed:** Localizing to EN/HI/MR translates interface labels and package headings; uploaded source text stays in its original language unless translated externally via optional Gemini API.
- **Model trade-offs:** Local `vit-gpt2` (`~151 MB` observed cold), `whisper-tiny` (`~75 MB` approx.), `yolos-tiny` (`~28 MB` approx.), `multilingual-e5-small` (`112.8 MB` observed quantized ONNX), and `tesseract.js` run privately without paid APIs but may miss fine visual details or misread tiny (~5 px) fonts.
- **Safety:** Camera Assist is an everyday reading/educational aid—**NOT** a certified mobility cane, navigation, obstacle-avoidance, medical, or emergency system.
- **WCAG disclaimer:** Automated `axe-core` audits catch DOM/ARIA/markup issues only and do **not** certify full WCAG 2.2 AA compliance.
- **Deferred post-hackathon:** Touchless Gesture Control (`HandLandmarker`), `@huggingface/transformers` v3 WebGPU migration, and YAMNet environmental sound alerts.
- **Static hosting:** Deploy `dist/` to any HTTPS static host (Vercel/Netlify/Cloudflare Pages) with explicit user approval; no backend server needed.
