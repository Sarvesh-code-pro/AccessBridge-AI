import type { CaptionCue, ContentKind, DetectedObject, LanguageCode } from '../types';
import type { HtmlAuditReport } from './htmlAuditor';
import { formatAuditReportText } from './htmlAuditor';
import { formatShortTime } from './subtitleFormat';
import type { TextIntelligenceReport } from './textIntelligence';
import type { CrossDocTopic, DuplicatePair } from './vectorStore';
import type { ZipEntry } from './zipBuilder';

export interface LearningPreferences {
  language: LanguageCode;
  explanationDepth: 'simple' | 'detailed';
  summaryLength: 'short' | 'comprehensive';
  presentationMode: 'text-first' | 'audio-first';
  dyslexiaFriendly: boolean;
  lowVision: boolean;
  revisionFocused: boolean;
}

export interface PackageSourceRecord {
  id: string;
  fileName: string;
  kind: ContentKind;
  sizeLabel: string;
  status: 'done' | 'partial' | 'failed' | 'skipped';
  engineLabel: string;
  extractedText: string;
  sceneCaption?: string;
  ocrText?: string;
  objects?: DetectedObject[];
  cues?: CaptionCue[];
  warnings: string[];
  error?: string;
}

export interface GroundedCollectionQuestion {
  id: string;
  question: string;
  answer: string;
  sourceFile: string;
  sourceParagraph: number;
}

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  sourceFile: string;
  sourceParagraph: number;
}

export interface LearningPackageInput {
  collectionName: string;
  goal: string;
  createdAt: number;
  sources: PackageSourceRecord[];
  summaryReport: TextIntelligenceReport;
  topics: CrossDocTopic[];
  duplicates: DuplicatePair[];
  questions: GroundedCollectionQuestion[];
  flashcards: FlashcardItem[];
  embeddingModel: 'multilingual-e5-small' | 'lexical-only';
  auditReport?: HtmlAuditReport | null;
  preferences: LearningPreferences;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'source'
  );
}

const LABELS: Record<
  LanguageCode,
  {
    skip: string;
    toc: string;
    overview: string;
    sources: string;
    summary: string;
    concepts: string;
    terminology: string;
    flashcards: string;
    quiz: string;
    extracted: string;
    images: string;
    transcripts: string;
    audit: string;
    limits: string;
    answerLabel: string;
    showAnswer: string;
    translationNote: string;
  }
> = {
  en: {
    skip: 'Skip to main content',
    toc: 'Package Navigation',
    overview: 'Collection Overview',
    sources: 'Source Documents & Status',
    summary: 'Consolidated Summary',
    concepts: 'Important Concepts & Cross-File Topics',
    terminology: 'Key Terminology',
    flashcards: 'Revision Flashcards',
    quiz: 'Practice Questions (Source-Grounded)',
    extracted: 'Extracted Text by Source',
    images: 'Image Descriptions & Detected Objects',
    transcripts: 'Audio & Video Transcripts',
    audit: 'Accessibility Audit Report (axe-core)',
    limits: 'Source References, Privacy & Processing Limitations',
    answerLabel: 'Grounded Answer',
    showAnswer: 'Reveal answer',
    translationNote:
      'Section labels are localized in English. Uploaded source content remains in its original language unless you explicitly run external Gemini translation.',
  },
  hi: {
    skip: 'मुख्य सामग्री पर जाएँ',
    toc: 'पैकेज नेविगेशन',
    overview: 'संग्रह अवलोकन',
    sources: 'स्रोत दस्तावेज़ और स्थिति',
    summary: 'समेकित सारांश',
    concepts: 'महत्वपूर्ण अवधारणाएँ और विषय',
    terminology: 'प्रमुख शब्दावली',
    flashcards: 'पुनरावृत्ति फ़्लैशकार्ड',
    quiz: 'अभ्यास प्रश्न (स्रोत-आधारित)',
    extracted: 'स्रोत के अनुसार निकाला गया पाठ',
    images: 'छवि विवरण और पहचान की गई वस्तुएँ',
    transcripts: 'ऑडियो और वीडियो प्रतिलेख',
    audit: 'सुगम्यता ऑडिट रिपोर्ट (axe-core)',
    limits: 'स्रोत संदर्भ, गोपनीयता और सीमाएँ',
    answerLabel: 'स्रोत-आधारित उत्तर',
    showAnswer: 'उत्तर दिखाएँ',
    translationNote:
      'शीर्षक हिंदी में हैं। अपलोड की गई मूल सामग्री अपनी मूल भाषा में रहती है; यह ऐप बिना बाहरी Gemini अनुवाद के ऑफ़लाइन अनुवाद का दावा नहीं करता।',
  },
  mr: {
    skip: 'मुख्य मजकुरावर जा',
    toc: 'पॅकेज नेव्हिगेशन',
    overview: 'संग्रह आढावा',
    sources: 'स्रोत दस्तऐवज आणि स्थिती',
    summary: 'एकत्रित सारांश',
    concepts: 'महत्त्वाच्या संकल्पना आणि विषय',
    terminology: 'प्रमुख संज्ञा',
    flashcards: 'उजळणी फ्लॅशकार्ड्स',
    quiz: 'सराव प्रश्न (स्रोत-आधारित)',
    extracted: 'स्रोतानुसार काढलेला मजकूर',
    images: 'प्रतिमा वर्णन आणि ओळखलेल्या वस्तू',
    transcripts: 'ऑडिओ आणि व्हिडिओ उतारे',
    audit: 'सुलभता तपासणी अहवाल (axe-core)',
    limits: 'स्रोत संदर्भ, गोपनीयता आणि मर्यादा',
    answerLabel: 'स्रोत-आधारित उत्तर',
    showAnswer: 'उत्तर पहा',
    translationNote:
      'विभागांची शीर्षके मराठीत आहेत. अपलोड केलेला मूळ मजकूर त्याच्या मूळ भाषेतच राहतो; बाह्य Gemini भाषांतराशिवाय ऑफलाइन भाषांतराचा दावा केला जात नाही.',
  },
};

export function selectSummaryBullets(
  report: TextIntelligenceReport,
  prefs: LearningPreferences
): string[] {
  const maxBullets = prefs.summaryLength === 'short' ? 3 : 6;
  const base = report.summaryBullets.slice(0, maxBullets);
  if (prefs.explanationDepth === 'simple') {
    return base.map((s) => (s.length > 180 ? `${s.slice(0, 177).trim()}…` : s));
  }
  return base;
}

export function buildLearningPackageHtml(input: LearningPackageInput): string {
  const prefs = input.preferences;
  const L = LABELS[prefs.language];
  const created = new Date(input.createdAt).toISOString().slice(0, 16).replace('T', ' ');
  const summaryBullets = selectSummaryBullets(input.summaryReport, prefs);

  const succeededCount = input.sources.filter((s) => s.status === 'done' || s.status === 'partial').length;
  const imageSources = input.sources.filter((s) => s.kind === 'image' && (s.sceneCaption || s.ocrText || (s.objects?.length ?? 0) > 0));
  const mediaSources = input.sources.filter((s) => s.cues && s.cues.length > 0);
  const textSources = input.sources.filter((s) => s.extractedText.trim().length > 0);

  const baseFontSize = prefs.lowVision ? '20px' : '16px';
  const letterSpacing = prefs.dyslexiaFriendly ? '0.03em' : 'normal';
  const wordSpacing = prefs.dyslexiaFriendly ? '0.08em' : 'normal';
  const lineHeight = prefs.dyslexiaFriendly ? '1.95' : '1.75';
  const bg = prefs.lowVision ? '#000000' : '#ffffff';
  const fg = prefs.lowVision ? '#ffffff' : '#0f172a';
  const muted = prefs.lowVision ? '#e2e8f0' : '#475569';
  const cardBg = prefs.lowVision ? '#111827' : '#f8fafc';
  const border = prefs.lowVision ? '#ffe600' : '#cbd5e1';
  const accent = prefs.lowVision ? '#ffe600' : '#1d4ed8';
  const accentText = prefs.lowVision ? '#000000' : '#ffffff';

  const summarySection = `<section id="sec-summary" aria-labelledby="h-summary" class="card accent-card">
    <h2 id="h-summary">${escapeHtml(L.summary)}</h2>
    <p class="meta">${prefs.summaryLength === 'short' ? 'Short' : 'Comprehensive'} • ${
      prefs.explanationDepth === 'simple' ? 'Plain / Concise' : 'Detailed'
    } • ${input.summaryReport.readabilityLabel} (${input.summaryReport.gradeLevel}) • ~${
      input.summaryReport.readingMinutes
    } min read</p>
    ${
      summaryBullets.length > 0
        ? `<ul>${summaryBullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('\n')}</ul>`
        : '<p>No summary bullets could be extracted from the supplied files.</p>'
    }
    ${
      prefs.presentationMode === 'audio-first'
        ? `<p class="tip"><strong>Audio-First Tip:</strong> Your screen reader or AccessBridge AI Text-to-Speech can read this summary directly from the top before diving into detailed sources.</p>`
        : ''
    }
  </section>`;

  const conceptsSection = `<section id="sec-concepts" aria-labelledby="h-concepts" class="card">
    <h2 id="h-concepts">${escapeHtml(L.concepts)}</h2>
    ${
      input.topics.length > 0
        ? `<ul class="topic-list">${input.topics
            .map(
              (t) =>
                `<li><strong>${escapeHtml(t.topic)}</strong> — ${t.totalCount} mention(s) across ${escapeHtml(
                  t.sources.join(', ')
                )}</li>`
            )
            .join('\n')}</ul>`
        : '<p>No recurring cross-file topics identified yet.</p>'
    }
    <h3>${escapeHtml(L.terminology)}</h3>
    ${
      input.summaryReport.keywords.length > 0
        ? `<p>${input.summaryReport.keywords
            .map((k) => `<span class="chip">${escapeHtml(k.word)} (${k.count})</span>`)
            .join(' ')}</p>`
        : '<p>No high-frequency terms found.</p>'
    }
  </section>`;

  const flashcardsSection = `<section id="sec-flashcards" aria-labelledby="h-flashcards" class="card">
    <h2 id="h-flashcards">${escapeHtml(L.flashcards)} (${input.flashcards.length})</h2>
    ${
      input.flashcards.length > 0
        ? input.flashcards
            .map(
              (fc) => `<details class="flashcard">
        <summary><strong>Q:</strong> ${escapeHtml(fc.front)}</summary>
        <p><strong>${escapeHtml(L.answerLabel)}:</strong> ${escapeHtml(fc.back)}<br /><span class="meta">Source: ${escapeHtml(
          fc.sourceFile
        )} • ¶${fc.sourceParagraph}</span></p>
      </details>`
            )
            .join('\n')
        : '<p>Not enough text sentences were available to generate flashcards.</p>'
    }
  </section>`;

  const quizSection = `<section id="sec-quiz" aria-labelledby="h-quiz" class="card">
    <h2 id="h-quiz">${escapeHtml(L.quiz)} (${input.questions.length})</h2>
    ${
      input.questions.length > 0
        ? `<ol>${input.questions
            .map(
              (q) => `<li>
        <p><strong>${escapeHtml(q.question)}</strong></p>
        <details><summary>${escapeHtml(L.showAnswer)}</summary>
          <p>${escapeHtml(q.answer)} <span class="meta">[${escapeHtml(q.sourceFile)} • ¶${q.sourceParagraph}]</span></p>
        </details>
      </li>`
            )
            .join('\n')}</ol>`
        : '<p>Insufficient text to build grounded practice questions.</p>'
    }
  </section>`;

  const sourcesSection = `<section id="sec-sources" aria-labelledby="h-sources" class="card">
    <h2 id="h-sources">${escapeHtml(L.sources)}</h2>
    <table>
      <caption class="sr-only">Uploaded files and processing status</caption>
      <thead>
        <tr>
          <th scope="col">File</th>
          <th scope="col">Type</th>
          <th scope="col">Size</th>
          <th scope="col">Status</th>
          <th scope="col">Engine</th>
        </tr>
      </thead>
      <tbody>
        ${input.sources
          .map(
            (s) => `<tr>
          <td>${escapeHtml(s.fileName)}</td>
          <td>${escapeHtml(s.kind.toUpperCase())}</td>
          <td>${escapeHtml(s.sizeLabel)}</td>
          <td>${escapeHtml(s.status.toUpperCase())}${s.error ? ` — ${escapeHtml(s.error)}` : ''}</td>
          <td>${escapeHtml(s.engineLabel)}</td>
        </tr>`
          )
          .join('\n')}
      </tbody>
    </table>
    ${
      input.duplicates.length > 0
        ? `<div class="warn-box"><h3>Duplicate / Overlapping Content Detected</h3><ul>${input.duplicates
            .map(
              (d) =>
                `<li>${escapeHtml(d.fileA)} &amp; ${escapeHtml(d.fileB)} — ~${d.overlapPercent}% overlap (${escapeHtml(
                  d.reason
                )})</li>`
            )
            .join('\n')}</ul></div>`
        : ''
    }
  </section>`;

  const extractedSection = `<section id="sec-extracted" aria-labelledby="h-extracted" class="card">
    <h2 id="h-extracted">${escapeHtml(L.extracted)}</h2>
    ${
      textSources.length > 0
        ? textSources
            .map(
              (s) => `<article class="source-block">
        <h3>${escapeHtml(s.fileName)} <span class="meta">(${escapeHtml(s.kind.toUpperCase())})</span></h3>
        ${s.extractedText
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter(Boolean)
          .map((p, idx) => `<p><span class="meta">[¶${idx + 1}]</span> ${escapeHtml(p).replace(/\n/g, '<br />')}</p>`)
          .join('\n')}
      </article>`
            )
            .join('\n')
        : '<p>No readable text was extracted.</p>'
    }
  </section>`;

  const imagesSection =
    imageSources.length > 0
      ? `<section id="sec-images" aria-labelledby="h-images" class="card">
      <h2 id="h-images">${escapeHtml(L.images)}</h2>
      ${imageSources
        .map(
          (s) => `<article class="source-block">
        <h3>${escapeHtml(s.fileName)}</h3>
        ${s.sceneCaption ? `<p><strong>Visual / Scene Description (AI estimate):</strong> ${escapeHtml(s.sceneCaption)}</p>` : ''}
        ${
          s.objects && s.objects.length > 0
            ? `<p><strong>Detected Objects (yolos-tiny):</strong> ${escapeHtml(
                s.objects.map((o) => `${o.label} (${o.position})`).join(', ')
              )}</p>`
            : ''
        }
        ${s.ocrText ? `<p><strong>OCR Text:</strong><br />${escapeHtml(s.ocrText).replace(/\n/g, '<br />')}</p>` : ''}
      </article>`
        )
        .join('\n')}
    </section>`
      : '';

  const transcriptsSection =
    mediaSources.length > 0
      ? `<section id="sec-transcripts" aria-labelledby="h-transcripts" class="card">
      <h2 id="h-transcripts">${escapeHtml(L.transcripts)}</h2>
      ${mediaSources
        .map(
          (s) => `<article class="source-block">
        <h3>${escapeHtml(s.fileName)}</h3>
        <ol class="cue-list">${(s.cues || [])
          .map(
            (c) =>
              `<li><span class="cue-time">[${formatShortTime(c.start)} – ${formatShortTime(c.end)}]</span> ${escapeHtml(
                c.text
              )}</li>`
          )
          .join('\n')}</ol>
      </article>`
        )
        .join('\n')}
    </section>`
      : '';

  const auditSection = `<section id="sec-audit" aria-labelledby="h-audit" class="card">
    <h2 id="h-audit">${escapeHtml(L.audit)}</h2>
    ${
      input.auditReport
        ? `<p><strong>Violations:</strong> ${input.auditReport.violationCount} (Critical: ${input.auditReport.countsByImpact.critical}, Serious: ${input.auditReport.countsByImpact.serious}, Moderate: ${input.auditReport.countsByImpact.moderate}, Minor: ${input.auditReport.countsByImpact.minor}) • <strong>Passed Rules:</strong> ${input.auditReport.passCount} • <strong>Manual Review:</strong> ${input.auditReport.incompleteCount}</p>
        <p class="meta">${escapeHtml(input.auditReport.note)}</p>`
        : '<p>Run the HTML Accessibility Auditor inside AccessBridge AI to attach an automated axe-core report.</p>'
    }
  </section>`;

  const limitsSection = `<section id="sec-limits" aria-labelledby="h-limits" class="card">
    <h2 id="h-limits">${escapeHtml(L.limits)}</h2>
    <ul>
      <li><strong>Translation Honesty:</strong> ${escapeHtml(L.translationNote)}</li>
      <li><strong>Search Index Mode:</strong> ${
        input.embeddingModel === 'multilingual-e5-small'
          ? 'Hybrid Semantic (Xenova/multilingual-e5-small, L2-normalized local IndexedDB vectors) + Lexical.'
          : 'Offline Lexical Keyword Matching (semantic model unavailable or skipped).'
      }</li>
      <li><strong>AI Accuracy:</strong> Local Vision AI, YOLOS object detection, Whisper Tiny, and Tesseract OCR may miss fine details or misread tiny fonts. Verify critical dates, names, and numbers against original files.</li>
      <li><strong>Safety Notice:</strong> Do not rely on automated descriptions for medical decisions, medication verification, street navigation, or emergency assistance.</li>
      <li><strong>WCAG Disclaimer:</strong> Automated axe-core checks verify DOM/ARIA markup only and do not establish full WCAG 2.2 AA certification.</li>
    </ul>
  </section>`;

  // Reorder major sections transparently based on explicit presentation preferences
  const orderedBlocks = prefs.revisionFocused
    ? [summarySection, conceptsSection, flashcardsSection, quizSection, sourcesSection, imagesSection, transcriptsSection, extractedSection, auditSection, limitsSection]
    : prefs.presentationMode === 'audio-first'
      ? [summarySection, conceptsSection, quizSection, flashcardsSection, sourcesSection, transcriptsSection, imagesSection, extractedSection, auditSection, limitsSection]
      : [summarySection, sourcesSection, conceptsSection, extractedSection, imagesSection, transcriptsSection, flashcardsSection, quizSection, auditSection, limitsSection];

  return `<!doctype html>
<html lang="${prefs.language}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(input.collectionName)} — Accessible Learning Package</title>
  <style>
    :root { color-scheme: ${prefs.lowVision ? 'dark' : 'light dark'}; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Atkinson Hyperlegible', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif;
      font-size: ${baseFontSize};
      line-height: ${lineHeight};
      letter-spacing: ${letterSpacing};
      word-spacing: ${wordSpacing};
      max-width: 78ch;
      margin: 0 auto;
      padding: 2rem 1.25rem 4rem;
      color: ${fg};
      background: ${bg};
    }
    ${
      prefs.lowVision
        ? ''
        : `@media (prefers-color-scheme: dark) {
      body { color: #f8fafc; background: #0b1120; }
      .card, .source-block { background: #111827 !important; border-color: #334155 !important; }
      .accent-card { background: #172554 !important; border-color: #60a5fa !important; }
      .meta, th { color: #cbd5e1 !important; }
      a { color: #93c5fd; }
      .chip { background: #1e293b !important; color: #f8fafc !important; border-color: #475569 !important; }
      .warn-box { background: #422006 !important; border-color: #f59e0b !important; color: #fef3c7 !important; }
      .cue-time { color: #93c5fd !important; }
    }`
    }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); }
    .skip-link {
      position: fixed; top: -120px; left: 1rem; z-index: 99;
      background: ${accent}; color: ${accentText}; padding: 0.65rem 1.1rem;
      border-radius: 0.5rem; font-weight: 700; text-decoration: none;
    }
    .skip-link:focus { top: 1rem; }
    a:focus-visible, summary:focus-visible { outline: 3px solid ${accent}; outline-offset: 3px; }
    header { border-bottom: 2px solid ${border}; padding-bottom: 1.25rem; margin-bottom: 1.5rem; }
    h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 0.5rem; }
    h2 { font-size: 1.35rem; margin: 0 0 0.75rem; line-height: 1.3; }
    h3 { font-size: 1.1rem; margin: 1.2rem 0 0.5rem; }
    .meta { font-size: 0.88em; color: ${muted}; }
    nav.toc { background: ${cardBg}; border: 1px solid ${border}; border-radius: 0.75rem; padding: 1rem 1.25rem; margin-bottom: 1.5rem; }
    nav.toc ul { margin: 0.4rem 0 0; padding-left: 1.25rem; columns: 2; gap: 1.5rem; }
    @media (max-width: 600px) { nav.toc ul { columns: 1; } }
    .card {
      background: ${cardBg}; border: 1px solid ${border}; border-radius: 0.75rem;
      padding: 1.25rem 1.4rem; margin-bottom: 1.25rem;
    }
    .accent-card { border-left: 6px solid ${accent}; }
    .tip { border-left: 3px solid ${accent}; padding-left: 0.75rem; font-size: 0.95em; }
    .warn-box { margin-top: 1rem; padding: 0.85rem 1rem; border: 1px solid #b45309; background: #fffbeb; color: #78350f; border-radius: 0.5rem; }
    .chip { display: inline-block; border: 1px solid ${border}; border-radius: 999px; padding: 0.15rem 0.65rem; margin: 0.2rem 0.25rem 0.2rem 0; font-size: 0.85em; }
    .flashcard { border: 1px solid ${border}; border-radius: 0.5rem; padding: 0.75rem 1rem; margin-bottom: 0.6rem; }
    .flashcard summary { cursor: pointer; font-weight: 600; }
    .source-block { border-top: 1px solid ${border}; padding-top: 0.9rem; margin-top: 0.9rem; }
    .source-block:first-of-type { border-top: 0; padding-top: 0; margin-top: 0; }
    table { width: 100%; border-collapse: collapse; font-size: 0.9em; }
    th, td { text-align: left; padding: 0.5rem 0.6rem; border-bottom: 1px solid ${border}; vertical-align: top; }
    .cue-list { list-style: none; padding: 0; margin: 0; }
    .cue-list li { padding: 0.4rem 0; border-bottom: 1px solid ${border}; }
    .cue-time { font-family: ui-monospace, monospace; font-weight: 700; color: ${accent}; margin-right: 0.5rem; }
    footer { border-top: 1px solid ${border}; margin-top: 2.5rem; padding-top: 1rem; font-size: 0.85em; color: ${muted}; }
    @media print { .skip-link, nav.toc { display: none; } body { max-width: none; color: #000 !important; background: #fff !important; } }
  </style>
</head>
<body>
  <a href="#main-content" class="skip-link">${escapeHtml(L.skip)}</a>
  <header>
    <h1>${escapeHtml(input.collectionName)}</h1>
    <p class="meta">Goal: ${escapeHtml(input.goal)} • ${succeededCount}/${input.sources.length} source(s) processed • ${created} UTC • AccessBridge AI</p>
  </header>
  <nav class="toc" aria-label="${escapeHtml(L.toc)}">
    <strong>${escapeHtml(L.toc)}</strong>
    <ul>
      <li><a href="#sec-summary">${escapeHtml(L.summary)}</a></li>
      <li><a href="#sec-concepts">${escapeHtml(L.concepts)}</a></li>
      <li><a href="#sec-flashcards">${escapeHtml(L.flashcards)}</a></li>
      <li><a href="#sec-quiz">${escapeHtml(L.quiz)}</a></li>
      <li><a href="#sec-sources">${escapeHtml(L.sources)}</a></li>
      <li><a href="#sec-extracted">${escapeHtml(L.extracted)}</a></li>
      ${imageSources.length > 0 ? `<li><a href="#sec-images">${escapeHtml(L.images)}</a></li>` : ''}
      ${mediaSources.length > 0 ? `<li><a href="#sec-transcripts">${escapeHtml(L.transcripts)}</a></li>` : ''}
      <li><a href="#sec-audit">${escapeHtml(L.audit)}</a></li>
      <li><a href="#sec-limits">${escapeHtml(L.limits)}</a></li>
    </ul>
  </nav>
  <main id="main-content">
    ${orderedBlocks.join('\n    ')}
  </main>
  <footer>
    <p>Generated locally by AccessBridge AI as semantic HTML5. No accounts or mandatory cloud APIs required.</p>
  </footer>
</body>
</html>`;
}

export function buildLearningPackageText(input: LearningPackageInput): string {
  const bullets = selectSummaryBullets(input.summaryReport, input.preferences);
  const lines: string[] = [
    `ACCESSBRIDGE AI — ACCESSIBLE LEARNING PACKAGE`,
    `Collection: ${input.collectionName}`,
    `Goal: ${input.goal}`,
    `Created: ${new Date(input.createdAt).toISOString()}`,
    `Index Mode: ${input.embeddingModel}`,
    `Sources: ${input.sources.length}`,
    '',
    `=== CONSOLIDATED SUMMARY (${input.summaryReport.readabilityLabel}) ===`,
    ...(bullets.length > 0 ? bullets.map((b, i) => `${i + 1}. ${b}`) : ['No summary available.']),
    '',
    `=== IMPORTANT CONCEPTS & TOPICS ===`,
    ...(input.topics.length > 0
      ? input.topics.map((t) => `- ${t.topic} (${t.totalCount} mentions across: ${t.sources.join(', ')})`)
      : ['None detected.']),
    '',
    `=== REVISION FLASHCARDS (${input.flashcards.length}) ===`,
    ...input.flashcards.map((f, i) => `${i + 1}. Q: ${f.front}\n   A: ${f.back} [${f.sourceFile} • ¶${f.sourceParagraph}]`),
    '',
    `=== PRACTICE QUESTIONS (${input.questions.length}) ===`,
    ...input.questions.map((q, i) => `${i + 1}. ${q.question}\n   Answer: ${q.answer} [${q.sourceFile} • ¶${q.sourceParagraph}]`),
    '',
    `=== SOURCE DOCUMENTS ===`,
    ...input.sources.map((s) => `- ${s.fileName} (${s.kind}, ${s.sizeLabel}) [${s.status}] — ${s.engineLabel}`),
    '',
    ...(input.duplicates.length > 0
      ? [
          `=== DUPLICATE / OVERLAP WARNINGS ===`,
          ...input.duplicates.map((d) => `- ${d.fileA} & ${d.fileB}: ~${d.overlapPercent}% overlap (${d.reason})`),
          '',
        ]
      : []),
    `=== EXTRACTED CONTENT ===`,
    ...input.sources
      .filter((s) => s.extractedText.trim())
      .map((s) => `\n--- SOURCE: ${s.fileName} (${s.kind.toUpperCase()}) ---\n${s.extractedText.trim()}`),
    '',
    `=== ACCESSIBILITY AUDIT REPORT ===`,
    input.auditReport ? formatAuditReportText(input.auditReport) : 'Not yet audited.',
    '',
    `=== LIMITATIONS & PRIVACY ===`,
    `Local-first processing. Automated checks do not certify full WCAG 2.2 AA compliance.`,
    `Uploaded content remains in its original language unless translated externally with explicit user consent.`,
  ];
  return lines.join('\n');
}

export function buildLearningPackageZipEntries(
  input: LearningPackageInput,
  htmlContent: string,
  textContent: string
): ZipEntry[] {
  const entries: ZipEntry[] = [
    { name: 'index.html', content: htmlContent },
    { name: 'learning-package.txt', content: textContent },
    {
      name: '01-flashcards-and-quiz.txt',
      content: [
        `FLASHCARDS (${input.flashcards.length})`,
        ...input.flashcards.map((f, i) => `${i + 1}. Q: ${f.front}\n   A: ${f.back} [${f.sourceFile} • ¶${f.sourceParagraph}]`),
        '',
        `PRACTICE QUESTIONS (${input.questions.length})`,
        ...input.questions.map((q, i) => `${i + 1}. ${q.question}\n   Answer: ${q.answer} [${q.sourceFile} • ¶${q.sourceParagraph}]`),
      ].join('\n'),
    },
    {
      name: '02-audit-report.txt',
      content: input.auditReport
        ? formatAuditReportText(input.auditReport)
        : 'Automated axe-core audit has not been run for this package.',
    },
    {
      name: 'manifest.json',
      content: JSON.stringify(
        {
          app: 'AccessBridge AI',
          collectionName: input.collectionName,
          goal: input.goal,
          createdAt: new Date(input.createdAt).toISOString(),
          embeddingModel: input.embeddingModel,
          preferences: input.preferences,
          sources: input.sources.map((s) => ({
            fileName: s.fileName,
            kind: s.kind,
            sizeLabel: s.sizeLabel,
            status: s.status,
            engineLabel: s.engineLabel,
            warnings: s.warnings,
            error: s.error,
          })),
          duplicates: input.duplicates,
          auditSummary: input.auditReport
            ? {
                violations: input.auditReport.violationCount,
                passed: input.auditReport.passCount,
                incomplete: input.auditReport.incompleteCount,
                critical: input.auditReport.countsByImpact.critical,
              }
            : null,
        },
        null,
        2
      ),
    },
  ];

  input.sources.forEach((s, idx) => {
    const content = [
      `Source: ${s.fileName}`,
      `Type: ${s.kind} | Size: ${s.sizeLabel} | Status: ${s.status}`,
      `Engine: ${s.engineLabel}`,
      '',
      ...(s.sceneCaption ? [`Scene Description:\n${s.sceneCaption}`, ''] : []),
      ...(s.objects && s.objects.length > 0
        ? [`Detected Objects: ${s.objects.map((o) => `${o.label} (${o.position})`).join(', ')}`, '']
        : []),
      ...(s.ocrText ? [`OCR Text:\n${s.ocrText}`, ''] : []),
      ...(s.extractedText ? [`Extracted Text:\n${s.extractedText}`] : []),
    ].join('\n');
    entries.push({
      name: `sources/${String(idx + 1).padStart(2, '0')}-${safeSlug(s.fileName)}.txt`,
      content,
    });
  });

  return entries;
}
