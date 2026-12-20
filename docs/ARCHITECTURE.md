# AccessBridge AI 3.0 — Technical Architecture

**Track:** ATLAS Hackathon — TC3: Accessible Everything  
**Design Principles:** Zero mandatory paid APIs • Zero mandatory authentication • Zero backend server • Local-first & privacy-first

## System Overview

```mermaid
flowchart TB
    U["User Input: Multi-File Drag & Drop / Voice / Natural-Language Goal"] --> BA["Bridge Agent (Multi-File & Single-File Modes)"]
    BA --> REG["16-Tool Allowlist Registry (src/agent/toolRegistry.ts)"]
    BA --> P1["Phase 1: Classify & Validate (12 files / 25 MB ea / 60 MB max)"]
    P1 --> P2["Phase 2: Parallel Light Queue (concurrency 2) — PDF.js, DOCX, VTT/SRT, HTML, TXT"]
    P2 --> P3["Phase 3: Serialized Heavy Queue — Tesseract OCR, vit-gpt2, yolos-tiny, Whisper Tiny"]
    P3 --> P4["Phase 4: Cross-Doc Synthesis — Summary, Topics, Jaccard Duplicates, Flashcards, Quiz"]
    P4 --> P5["Phase 5: IndexedDB v2 Collections (multilingual-e5-small or Lexical Fallback)"]
    P5 --> P6["Phase 6: Learning Package (HTML5 + TXT + Pure-TS PKZIP) + Isolated axe-core Audit"]
    P6 --> OUT["TTS Read Aloud + Cross-Doc Search + Download ZIP / HTML / TXT"]
    BA -.->|"Optional & Human-Confirmed Only"| GEM["Google Gemini REST (Memory / Session Key)"]
```

## Navigation Structure (`10` Studios)

- **Core Studios (`Alt+1`–`Alt+5`):**
  - `Bridge Agent` *(Flagship)* — Multi-File Learning Package & Single-File Workflow
  - `Workspace` — Smart content router (**21** file-picker `accept` / **30** classifier-recognized extensions), Paste & Read, System Readiness & Pre-Cache Dashboard
  - `Camera Assist` — Webcam / mobile rear camera scene summary, dual-pass OCR, YOLOS-tiny object detection (*safety-disclaimed everyday aid only*)
  - `Live Captions` — Real-time Web Speech API (`en-IN`/`hi-IN`/`mr-IN`), visual audio meter, `A−/A+`, Full-Stage mode
  - `Text-to-Speech` — Browser Speech Synthesis studio, synced sentence highlight, sticky playback bar
- **Smart Tools (`Alt+6`–`Alt+0`):**
  - `Image Descriptions` — `vit-gpt2` ONNX + Canvas CV + dual-pass dark OCR + optional Gemini API
  - `OCR Scanner` — `tesseract.js` v5 WASM (`eng`/`hin`/`mar`), 2× upscaling, noise cleanup, multi-page append
  - `Document Reader` — `pdfjs-dist` + `mammoth` DOCX, scanned-PDF OCR fallback, NLP summary, Hybrid Semantic RAG, Ask Your Document, Devanagari-safe Bionic Focus
  - `Video Captions` — 16 kHz Web Audio resampling + Whisper Tiny ONNX, VTT/SRT import/export, `<track>` reload
  - `HTML Auditor` — Unmodified `axe-core` v4.10 executed inside an opaque-origin sandboxed iframe with random-nonce CSP

## Bridge Agent Allowlisted Tool Registry (`16` Tools)

Defined in `src/agent/toolRegistry.ts`. The agent cannot execute arbitrary code or unregistered function names (`isAllowlistedTool()`).

1. `inspect_file`
2. `extract_document`
3. `run_ocr`
4. `describe_image`
5. `detect_objects`
6. `transcribe_media`
7. `summarize_text`
8. `retrieve_and_answer`
9. `generate_quiz`
10. `export_accessible_html`
11. `export_subtitles`
12. `audit_html_export`
13. `read_aloud`
14. `apply_accessibility_setting`
15. `index_collection`
16. `build_learning_package`

## Multi-File Orchestration & Fault Isolation

Implemented in `src/agent/multiFileOrchestrator.ts`:
- **Guardrails:** max `12` files per collection, `25 MB` per file, `60 MB` total batch.
- **Resource-aware scheduling:** lightweight document/text parsers run in parallel (`concurrency = 2`), while heavy WASM/ONNX engines (Tesseract, `vit-gpt2`, `yolos-tiny`, `whisper-tiny`) serialize one at a time to protect browser memory.
- **Fault isolation:** corrupted or unsupported files fail/skip cleanly without halting other files; users can retry individual failed files.
- **Cancellation & cleanup:** active ONNX workers terminate on cancel; Tesseract workers terminate and object URLs revoke in `finally` blocks.

## Security & Privacy Architecture

- **No persistent plaintext API keys:** Optional Gemini keys live in memory by default, or opt-in `sessionStorage` for the active tab only—never in `localStorage`.
- **Human-in-the-loop confirmation:** Explicit user confirmation is required before sending content to external Gemini APIs.
- **HTML Audit isolation:** Untrusted HTML strips `<script>`, `on*=` attributes, `<meta http-equiv>`, embeds, and `javascript:` URLs, then executes unmodified `axe-core/axe.min.js?raw` inside `<iframe sandbox="allow-scripts">` (no `allow-same-origin`) with a random-nonce `default-src 'none'` CSP.
- **Safe exports & ZIP packaging:** HTML exports escape all interpolated content; `src/utils/zipBuilder.ts` sanitizes paths against traversal (`../`), computes CRC-32 checksums, and uses UTF-8 filename flags (`0x0800`).
- **Prompt-injection mitigation:** Uploaded documents are passed to optional cloud models strictly as untrusted delimited data.
- **User-controlled deletion:** Saved IndexedDB v2 collections (`accessbridge_vectors_v1`) support individual and full deletion.
