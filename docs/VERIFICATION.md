# AccessBridge AI 3.0 — Verification Matrix, Models & Manual Checklist

## AI Model & Dependency Inventory

| Capability | Model / Library | Observed / Approx. Size | Runtime | Local Cache |
|---|---|---|---|---|
| Image Captioning | `Xenova/vit-gpt2-image-captioning` (`@xenova/transformers` v2) | `~151 MB` (observed cold) | Web Worker (WASM/CPU) | Browser Cache API |
| Speech Transcription | `Xenova/whisper-tiny` (`@xenova/transformers` v2) | `~75 MB` (approx.) | Web Worker (WASM/CPU) | Browser Cache API |
| Multilingual Embeddings | `Xenova/multilingual-e5-small` (`@xenova/transformers` v2) | `112.8 MB` (observed quantized ONNX) | Web Worker (WASM/CPU) | Browser Cache API + IndexedDB v2 |
| Object Detection | `Xenova/yolos-tiny` (`@xenova/transformers` v2) | `~28 MB` (approx.) | Web Worker (WASM/CPU) | Browser Cache API |
| Multilingual OCR | `tesseract.js` v5 (`eng`, `hin`, `mar`) | `2–15 MB` / language | WASM | Browser Cache API |
| PDF & DOCX Parsers | `pdfjs-dist` v4, `mammoth` v1.8 | Bundled lazy JS chunks | Browser | App shell cache |
| HTML Accessibility Audit | `axe-core` v4.10 (`axe.min.js?raw`) | `148.8 kB` gzip (lazy) | Opaque-origin sandboxed iframe | App shell cache |
| PKZIP Packager | Pure-TS `src/utils/zipBuilder.ts` | `0` external deps | Browser | Bundled |
| Optional Cloud Upgrade | Google Gemini API (`gemini-2.0-flash` / `2.5-flash`) | `0 MB` | External HTTPS (user key) | Memory / opt-in `sessionStorage` |

**WebGPU Note:** System Readiness probes `navigator.gpu?.requestAdapter()` while honestly reporting `Active: WASM / CPU` because `@xenova/transformers` v2 executes on WASM/CPU.

**Dependency Licenses:** MIT (`react`, `react-dom`, `vite`, `tailwindcss`, `postcss`, `autoprefixer`, `@vitejs/plugin-react`, `@types/react`, `@types/react-dom`), Apache-2.0 (`@xenova/transformers`, `pdfjs-dist`, `tesseract.js`, `typescript`), BSD-2-Clause (`mammoth`), ISC (`lucide-react`), MPL-2.0 (`axe-core`, unmodified).

---

## Feature Verification Matrix

| Feature / Check | Status | Evidence |
|---|---|---|
| TypeScript & Vite Production Build | **Passed** | `2,068` modules, `0` errors; initial `index` **45.34 kB gzip**, lazy `BridgeAgentPage` **32.39 kB gzip** |
| Unit Tests (`tests/*.ts`) | **Passed** | **21 / 21** (`8` core + `1` OCR cleanup + `6` V2 16-tool + `6` V3 multi-file) |
| Multi-File 4-File Demo Pack (`PDF + PNG + VTT + TXT`) | **Passed** | `6/6` phases done; `10` topics, `8` flashcards, `10` quiz Qs |
| Real `multilingual-e5-small` Embeddings & RAG | **Passed** | Downloaded `112.8 MB` quantized ONNX; `"deaf learners"` scored `captions.txt` **`0.911 (sem: 0.873, lex: 1)`** & `good.txt` **`0.572 (sem: 0.817, lex: 0)`** |
| Fault Isolation (`good.txt` + `corrupt.pdf` + `unsupported.xyz`) | **Passed** | `good.txt` `done` (`30ms`, audited package `0` violations / `37` passed rules), `corrupt.pdf` `failed`, `unsupported.xyz` `skipped` |
| Out-of-Scope Lexical Query Refusal | **Passed** | `"quantum black hole"` → honest `"Insufficient information found"` (`0` cards) |
| Cross-Doc Source Filtering | **Passed** | `"captions"` filtered to `inclusive-design-notes.txt` → strictly `[¶4]` |
| IndexedDB v2 Load & Delete | **Passed** | `Load`, `Delete`, and `Delete All Collections` → `0` remaining |
| Learning Package `axe-core` Self-Audit | **Passed** | `0` violations (`Critical/Serious/Moderate/Minor: 0`), `37` passed rules, `0` manual review |
| PKZIP Archive Extraction | **Passed** | Extracted `index.html`, `manifest.json`, and UTF-8 Devanagari `sources/01-notes.txt` via OS unzip |
| Tab State Persistence (`Multi-File` ↔ `Single-File`) | **Passed** | Queue, timeline, and generated package preserved |
| Theme Contrast (`28` pairs) & Mobile (`390×844`) | **Passed** | `28/28` ≥ 4.5:1 AA; zero horizontal overflow |
| EN / HI / MR i18n Parity | **Passed** | `188 / 188` keys matched (`0` missing) |
| Console / Network / Secret Hygiene | **Passed** | `0` JS/React errors, `0` 4xx/5xx, `0` hardcoded secrets, `0` `dangerouslySetInnerHTML` |
| Offline App Shell (`sw.js` v3) | **Partially Working** | `SW: Active`, `Offline Cache (11 shell)`; SpeechRecognition requires vendor internet; ONNX models require one initial download |
| Camera Assist (`Detect Objects`) | **Partially Working** | UI & `0..1`→`0..100%` box scaling verified; physical webcam requires manual test |
| Failed | **None** | `0` unresolved automated failures |
| Physical Camera / Mic / Audible TTS / Spoken Whisper / 200% Zoom / NVDA / Airplane Mode | **Manual Testing Required** | Use checklist below |

---

## Manual Physical Hardware Testing Checklist

1. **Pre-cache on Wi-Fi:** Open **Workspace (`Alt+2`) → System Readiness** in Chrome or Edge and cache Vision AI (`~151 MB`), Whisper Tiny (`~75 MB`), Embeddings (`~118 MB`), and Object Detector (`~28 MB`).
2. **Webcam (`Camera Assist`, `Alt+3`):** Start camera → choose **Detect Objects** → capture a cup/phone/bottle → verify yellow boxes align properly and stop camera cleanly.
3. **Microphone (`Live Captions`, `Alt+4` & `Alt+V`):** Test `EN`, `HI`, `MR` captions, Full-Stage mode, and voice commands (`"open bridge agent"`, `"open html auditor"`).
4. **Audible TTS (`Alt+5`):** Play sample passage, test `0.8x–1.5x` speed, Pause/Resume/Stop, and check installed `hi-IN`/`mr-IN` voices.
5. **Spoken Audio/Video (`Alt+9`):** Upload a 10–30s spoken `.mp4`/`.mp3` → run Whisper Tiny → confirm synced `<track>` playback.
6. **ZIP Extraction:** Download `.zip` from **Multi-File Learning Package**, extract, open `index.html`, and test `<details>` flashcards via keyboard.
7. **200% Zoom & Screen Reader:** Check layout at `200%` browser zoom and spot-check with NVDA or Windows Narrator.
8. **Airplane Mode:** Turn off Wi-Fi, reload, and verify cached app shell + 4-file demo pack work in lexical mode.
9. **Optional Gemini:** If using a temporary key, verify human confirmation appears before external requests and that no key is written to `localStorage`.

---

## Honest Limitations

- **No offline translation claimed:** Localizing to EN/HI/MR translates interface labels and package section headings; uploaded content stays in its original language unless external Gemini translation is explicitly run.
- **Safety:** Camera Assist (~80 COCO classes) is **not** a mobility cane, navigation, obstacle-avoidance, medical, or emergency device.
- **WCAG disclaimer:** Automated `axe-core` audits detect DOM/ARIA/markup issues only and do **not** establish full WCAG 2.2 AA certification.
- **Deferred roadmap:** Touchless Gesture Control (`HandLandmarker`), `@huggingface/transformers` v3 WebGPU migration, and YAMNet environmental sound alerts.
