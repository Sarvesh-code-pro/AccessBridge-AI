# AccessBridge AI 3.0 — Project Description, Demo Script & Judge Q&A

## Concise Project Description

**AccessBridge AI 3.0** is a privacy-first, local-first, **multi-file agentic digital accessibility platform** for learners and professionals with visual impairments, hearing impairments, dyslexia, or low vision across **English (`en`), Hindi (`hi`), and Marathi (`mr`)**.

With **zero mandatory paid APIs**, **zero login**, and **zero backend server**, users drop up to 12 mixed educational materials (PDFs, scanned documents, DOCX, images, audio/video, WebVTT/SRT subtitles, HTML, and TXT notes) and give one natural-language goal. **Bridge Agent** coordinates **16 allowlisted tools** across parallel text extraction, serialized local Vision AI/OCR/Whisper pipelines, duplicate detection, cross-document topic clustering, **IndexedDB v2** semantic retrieval (`multilingual-e5-small`), flashcard/quiz generation with exact `[file • ¶N]` citations, pure-TS **PKZIP** learning-package export, and self-auditing via **`axe-core` v4.10** inside an opaque-origin sandboxed iframe.

---

## Three-Minute Demonstration Script

1. **0:00–0:20 (Hook):** *"Accessibility breaks when every file needs a different paid tool. AccessBridge AI 3.0 turns any messy folder of files into one accessible learning package—locally, privately, and free."*
2. **0:20–1:15 (Flagship Multi-File Studio):** In **Bridge Agent (`Alt+1`) → Multi-File Learning Package**, click **`Load 4-File Demo Pack`** → toggle personalization (`Dyslexia-friendly`, `Low-Vision 20px`, `Audio-First`) → click **`Transform All Files`** → narrate the **6-phase live timeline** ending with **`axe-core`: `0` violations, `37` passed rules**.
3. **1:15–1:45 (Semantic Search & Exports):** Search `"deaf learners"` (hybrid semantic + lexical `[file • ¶N]` citations) → search `"quantum black hole"` (honest refusal) → click **`Download ZIP Package`** and **`Read Summary`**.
4. **1:45–2:15 (Security & Privacy):** Open **HTML Auditor** → run **Test Inaccessible Sample** (`2 Critical, 3 Serious` caught in opaque-origin sandbox) → return and click **`Delete All Collections`**.
5. **2:15–2:45 (Camera Assist & Multilingual):** Show safety disclaimer + `Detect Objects` mode, switch UI to **`मरा`** / **`हिं`**, and show Devanagari-safe Bionic Focus in **Document Reader**.
6. **2:45–3:00 (Close):** *"Zero mandatory paid APIs. Zero accounts. Zero server GPU costs—scaling cleanly to every student with a browser."*

---

## Judge Q&A

- **Q: How is this not just a ChatGPT/Gemini wrapper?**  
  Extraction, OCR, Vision AI, object detection, Whisper transcription, embeddings, ZIP packaging, and `axe-core` auditing all run **locally in the browser** with zero mandatory API keys or accounts. Gemini is strictly optional and gated behind human confirmation.
- **Q: How do you prevent arbitrary code execution, XSS, and prompt injection?**  
  Every tool must pass `isAllowlistedTool()` against the strict 16-tool registry. Untrusted HTML runs only inside an **opaque-origin `<iframe sandbox="allow-scripts">` (no `allow-same-origin`)** with `<script>`, `on*=`, embeds, and `javascript:` URLs stripped plus a random-nonce CSP. HTML exports escape all text, and optional cloud prompts wrap documents as untrusted data.
- **Q: Why serialize heavy AI tasks instead of running all models at once?**  
  Parallelizing lightweight parsers (`concurrency 2`) while serializing heavy WASM/ONNX models protects low-RAM student laptops and mobile browsers from crashing.
- **Q: Do you claim offline translation or full WCAG 2.2 AA compliance?**  
  No. We clearly distinguish localized interface labels from original-language source text, and state explicitly that automated `axe-core` checks do not certify full WCAG 2.2 AA compliance.
