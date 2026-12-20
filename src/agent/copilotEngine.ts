import { isAllowlistedTool, type AgentToolId } from './toolRegistry';
import { rankChunksRrfMmr, type RrfMmrMatch, type VectorChunk } from '../utils/vectorStore';
import type { LanguageCode } from '../types';

export type CopilotActionKind =
  | 'apply_setting'
  | 'delete_collections'
  | 'read_aloud'
  | 'navigate_tab'
  | 'use_gemini';

export interface CopilotProposedAction {
  id: string;
  toolId: AgentToolId;
  actionKind: CopilotActionKind;
  label: string;
  rationale: string;
  payload: string;
  sensitive: boolean;
  external: boolean;
  status: 'pending' | 'approved' | 'dismissed' | 'executed';
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'copilot';
  text: string;
  timestamp: number;
  explanation?: string;
  retrievalMode?: string;
  citations?: RrfMmrMatch[];
  actions?: CopilotProposedAction[];
}

export interface CopilotContextSnapshot {
  collectionName: string;
  sourceNames: string[];
  summaryBullets: string[];
  weakTopics: string[];
  chunks: VectorChunk[];
  language: LanguageCode;
  hasGeminiKey: boolean;
  auditSummary?: string;
}

/**
 * Deterministic, explainable, context-aware Copilot response engine.
 * Reuses the strict 16-tool allowlist and RRF+MMR cross-document reranker.
 * Zero fake AI outputs; sensitive actions always emit approval cards.
 */
export function buildCopilotTurn(
  userInput: string,
  ctx: CopilotContextSnapshot,
  queryVector: number[] | null = null
): CopilotMessage {
  const raw = userInput.trim();
  const g = raw.toLowerCase();
  const now = Date.now();
  const id = `cp-${now}-${Math.random().toString(36).slice(2, 6)}`;

  const makeAction = (
    toolId: AgentToolId,
    actionKind: CopilotActionKind,
    label: string,
    rationale: string,
    payload: string,
    sensitive: boolean,
    external = false
  ): CopilotProposedAction | null => {
    if (!isAllowlistedTool(toolId)) return null;
    return {
      id: `act-${now}-${Math.random().toString(36).slice(2, 6)}`,
      toolId,
      actionKind,
      label,
      rationale,
      payload,
      sensitive,
      external,
      status: 'pending',
    };
  };

  // 1. Destructive data deletion → ALWAYS requires human approval card
  if (/delete.*collection|clear.*index|wipe.*data|delete all|हटा|मिटा/.test(g)) {
    const act = makeAction(
      'index_collection',
      'delete_collections',
      'Delete All IndexedDB Collections',
      'User explicitly asked to remove stored local vector collections. Confirm before irreversible deletion.',
      'delete_all',
      true,
      false
    );
    return {
      id,
      role: 'copilot',
      timestamp: now,
      text: 'This will permanently delete all saved multi-file collections and vector embeddings from IndexedDB on this browser. Please confirm below.',
      explanation: 'Safety gate triggered: irreversible local data deletion requires explicit human approval.',
      actions: act ? [act] : [],
    };
  }

  // 2. Explicit accessibility profile / theme / language requests → approval card
  const settingMap: { test: RegExp; payload: string; label: string; rationale: string }[] = [
    { test: /high contrast|yellow contrast|उच्च कॉन्ट्रास्ट|हाई कॉन्ट्रास्ट/, payload: 'high-contrast', label: 'Enable High-Contrast Yellow/Black', rationale: 'Matches your request for high-contrast visibility (15.62:1+ AAA token ratios).' },
    { test: /dyslexia|डिस्लेक्सिया/, payload: 'dyslexia', label: 'Apply Dyslexia Focus Profile', rationale: 'Widens letter/line spacing and uses calm reading typography.' },
    { test: /low vision|कम दृष्टि/, payload: 'low-vision', label: 'Apply Low-Vision Profile', rationale: 'Increases text scale and switches to high-contrast Yellow/Black.' },
    { test: /dark mode|night mode|डार्क मोड|गडद/, payload: 'dark', label: 'Switch to Dark Theme', rationale: 'Reduces screen glare in low-light environments.' },
    { test: /light mode|day mode|लाइट मोड/, payload: 'light', label: 'Switch to Light Theme', rationale: 'Uses balanced daylight readability contrast.' },
    { test: /reading ruler|रूलर/, payload: 'reading-ruler', label: 'Toggle Reading Ruler Overlay', rationale: 'Helps track one line of text at a time.' },
    { test: /switch to hindi|in hindi|हिंदी|हिन्दी/, payload: 'hindi', label: 'Switch Interface to Hindi (हिन्दी)', rationale: 'Localizes UI labels and controls to Hindi (source docs stay in original language).' },
    { test: /switch to marathi|in marathi|मराठी/, payload: 'marathi', label: 'Switch Interface to Marathi (मराठी)', rationale: 'Localizes UI labels and controls to Marathi (source docs stay in original language).' },
    { test: /switch to english|english mode/, payload: 'english', label: 'Switch Interface to English', rationale: 'Localizes UI labels and controls to English.' },
  ];
  const matchedSettings = settingMap.filter((s) => s.test.test(g));
  if (matchedSettings.length > 0 && !/explain|what|how|why|find|search/.test(g)) {
    const actions = matchedSettings
      .map((s) => makeAction('apply_accessibility_setting', 'apply_setting', s.label, s.rationale, s.payload, true, false))
      .filter((a): a is CopilotProposedAction => Boolean(a));
    return {
      id,
      role: 'copilot',
      timestamp: now,
      text: `I can apply ${actions.length} explicit accessibility preference${actions.length === 1 ? '' : 's'} globally. Review and approve below (AccessBridge never changes profiles silently or infers disabilities).`,
      explanation: 'Decision rationale: Matched explicit preference keywords and routed through allowlisted tool "apply_accessibility_setting".',
      actions,
    };
  }

  // 3. Explainability query ("why did you pick / how does this work")
  if (/why did you|how does (?:this|copilot|retrieval|rrf)|explain your decision/.test(g)) {
    return {
      id,
      role: 'copilot',
      timestamp: now,
      text: [
        'Here is how I make decisions transparently:',
        '1. Every action maps strictly to the 16-tool allowlist (no arbitrary code execution).',
        '2. Retrieval uses Reciprocal Rank Fusion (RRF, k=60) + Maximal Marginal Relevance (MMR, λ=0.72) so citations stay accurate AND diverse across files.',
        '3. Sensitive actions (theme/profile changes, external Gemini API calls, or deleting IndexedDB data) pause for your explicit approval.',
        '4. All uploaded documents are treated as untrusted data, never executable instructions.',
      ].join('\n'),
      explanation: 'Local transparency explainer — zero external API call used.',
    };
  }

  // 4. Read summary aloud
  if (/read .*aloud|read summary|speak|listen|सुनाओ|वाचून/.test(g)) {
    const spoken = ctx.summaryBullets.join('. ') || 'Transform files first so I have a summary to read aloud.';
    const act = makeAction('read_aloud', 'read_aloud', 'Read Summary Aloud', 'Triggers browser Speech Synthesis on the active collection summary.', spoken, false, false);
    return {
      id,
      role: 'copilot',
      timestamp: now,
      text: ctx.summaryBullets.length > 0
        ? `Ready to read your ${ctx.summaryBullets.length}-bullet summary aloud. Click Approve below to start Text-to-Speech.`
        : 'No collection summary is loaded yet. Run Multi-File Learning Package first.',
      explanation: 'Selected allowlisted tool "read_aloud" (local browser Speech Synthesis).',
      actions: act && ctx.summaryBullets.length > 0 ? [act] : [],
    };
  }

  // 5. Knowledge Graph navigation
  if (/knowledge graph|concept map|show graph|show connections/.test(g)) {
    const act = makeAction('index_collection', 'navigate_tab', 'Open AI Knowledge Graph', 'Visualizes sources, concepts, co-occurrences, and semantic similarity links.', 'graph', false, false);
    return {
      id,
      role: 'copilot',
      timestamp: now,
      text: 'Opening the interactive AI Knowledge Graph lets you inspect connected concepts and source passages using mouse, keyboard, or Screen-Reader List View.',
      explanation: 'Routed to the Knowledge Graph tab using the active IndexedDB collection.',
      actions: act ? [act] : [],
    };
  }

  // 6. Adaptive Study Companion / Weak topics
  if (/weak topic|weak concept|quiz|study companion|revision|flashcard|practice/.test(g)) {
    const weakText = ctx.weakTopics.length > 0
      ? `Your Study Companion currently flags these weak concept(s): ${ctx.weakTopics.join(', ')}. `
      : '';
    const related =
      ctx.chunks.length > 0 && ctx.weakTopics.length > 0
        ? rankChunksRrfMmr(ctx.weakTopics.join(' '), queryVector, ctx.chunks, 3)
        : [];
    const act = makeAction('generate_quiz', 'navigate_tab', 'Launch Adaptive Study Companion', 'Prioritizes weak concepts with spaced repetition and source-grounded explanations.', 'study', false, false);
    return {
      id,
      role: 'copilot',
      timestamp: now,
      text: `${weakText}${
        related.length > 0
          ? `I found ${related.length} diversified source passage(s) using RRF+MMR to reinforce those ideas.`
          : 'Open the Adaptive Study Companion to practice spaced-repetition cards and automatically track weak concepts.'
      }`,
      explanation: 'Connected Study Companion mastery state with RRF+MMR source retrieval.',
      retrievalMode: related.length > 0 ? 'RRF (k=60) + MMR (λ=0.72)' : undefined,
      citations: related,
      actions: act ? [act] : [],
    };
  }

  // 7. Audit status query
  if (/audit|axe|wcag|violation/.test(g)) {
    return {
      id,
      role: 'copilot',
      timestamp: now,
      text: ctx.auditSummary
        ? `Latest isolated axe-core audit on "${ctx.collectionName}": ${ctx.auditSummary}. Reminder: automated audits verify DOM/ARIA markup only and do not certify full WCAG 2.2 AA compliance.`
        : 'No audit result is loaded yet. Run Multi-File Learning Package to automatically audit your generated package inside an opaque-origin sandbox.',
      explanation: 'Read active CollectionWorkspaceResult audit metadata locally.',
    };
  }

  // 8. Summary overview
  if (/summarize|summary|key points|overview|सारांश/.test(g) && ctx.summaryBullets.length > 0) {
    return {
      id,
      role: 'copilot',
      timestamp: now,
      text: `Summary for "${ctx.collectionName}" (${ctx.sourceNames.length} source(s)):\n` +
        ctx.summaryBullets.map((b, i) => `${i + 1}. ${b}`).join('\n'),
      explanation: 'Returned deterministic extractive summary bullets from the active multi-file package.',
    };
  }

  // 9. Default: Grounded cross-document retrieval using RRF + MMR reranking!
  if (ctx.chunks.length === 0) {
    return {
      id,
      role: 'copilot',
      timestamp: now,
      text: 'No multi-file collection is loaded yet. Go to "Multi-File Learning Package", click "Load 4-File Demo Pack" (or upload your own files), and run "Transform All Files" so I can answer with grounded citations.',
      explanation: 'Zero active passages in context — refusing to fabricate answers.',
    };
  }

  const hits = rankChunksRrfMmr(raw, queryVector, ctx.chunks, 4);
  const strongHits = queryVector ? hits.filter((h) => h.rrfScore >= 0.45) : hits;

  if (strongHits.length === 0) {
    const actions: CopilotProposedAction[] = [];
    if (ctx.hasGeminiKey) {
      const gem = makeAction(
        'retrieve_and_answer',
        'use_gemini',
        'Ask Optional Gemini (External API)',
        'Local retrieval found no matching source passage. Send top context to Google Gemini only with your explicit approval.',
        raw,
        true,
        true
      );
      if (gem) actions.push(gem);
    }
    return {
      id,
      role: 'copilot',
      timestamp: now,
      text: 'Insufficient information found in the active collection to answer that safely. Try keywords from your uploaded files, or add an optional Gemini key if you want broader phrasing support.',
      explanation: 'Honest refusal: RRF+MMR retrieval found no sufficiently matching grounded source passage.',
      retrievalMode: queryVector ? 'RRF + MMR (Semantic + Lexical)' : 'RRF + MMR (Offline Lexical)',
      actions,
    };
  }

  const actions: CopilotProposedAction[] = [];
  if (ctx.hasGeminiKey) {
    const gem = makeAction(
      'retrieve_and_answer',
      'use_gemini',
      'Synthesize Answer via Optional Gemini',
      'Sends ONLY the matched source excerpts (wrapped as untrusted data) to Google Gemini for natural synthesis.',
      raw,
      true,
      true
    );
    if (gem) actions.push(gem);
  }

  return {
    id,
    role: 'copilot',
    timestamp: now,
    text: `Found ${strongHits.length} diverse, grounded passage(s) across ${new Set(strongHits.map((h) => h.fileName)).size} source(s) using RRF + MMR reranking:`,
    explanation: 'Selected allowlisted tool "retrieve_and_answer" with Reciprocal Rank Fusion (k=60) + Maximal Marginal Relevance (λ=0.72) to avoid redundant excerpts.',
    retrievalMode: queryVector ? 'RRF + MMR (Semantic E5 + Lexical)' : 'RRF + MMR (Offline Lexical)',
    citations: strongHits,
    actions,
  };
}
