import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Loader2,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  buildCopilotTurn,
  type CopilotContextSnapshot,
  type CopilotMessage,
  type CopilotProposedAction,
} from '../agent/copilotEngine';
import { useAccessibility } from '../context/AccessibilityContext';
import { runLocalEmbeddings } from '../utils/mlClient';
import { askDocumentWithOptionalGemini } from '../utils/optionalGemini';

interface CopilotPanelProps {
  contextSnapshot: CopilotContextSnapshot;
  externalPrompt?: string | null;
  onConsumeExternalPrompt?: () => void;
  onSpeak: (text: string, title?: string) => void;
  onNavigateSubtab: (tab: 'graph' | 'study' | 'package') => void;
  onDeleteAllCollections: () => Promise<void>;
}

export const CopilotPanel: React.FC<CopilotPanelProps> = ({
  contextSnapshot,
  externalPrompt,
  onConsumeExternalPrompt,
  onSpeak,
  onNavigateSubtab,
  onDeleteAllCollections,
}) => {
  const { geminiApiKey, settings, setTheme, setLanguage, applyPersona, updateSettings } =
    useAccessibility();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      id: 'cp-welcome',
      role: 'copilot',
      timestamp: Date.now(),
      text: 'Hello! I am your Context-Aware Accessibility Copilot. Ask grounded questions across your transformed files, check weak study topics, open the Knowledge Graph, or request explicit accessibility settings—every sensitive action pauses for your approval.',
      explanation: 'Local-first • 16-tool allowlist • RRF + MMR reranking • Zero arbitrary code execution',
    },
  ]);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const sendPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || busy) return;
    setInput('');
    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setBusy(true);

    try {
      let queryVec: number[] | null = null;
      const hasSemantic = contextSnapshot.chunks.some((c) => c.vector && c.vector.length > 0);
      if (hasSemantic) {
        try {
          const res = await runLocalEmbeddings([`query: ${clean}`]);
          if (res.vectors?.[0]) queryVec = res.vectors[0];
        } catch {
          queryVec = null;
        }
      }
      const reply = buildCopilotTurn(
        clean,
        { ...contextSnapshot, hasGeminiKey: Boolean(geminiApiKey.trim()) },
        queryVec
      );
      setMessages((prev) => [...prev, reply]);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (externalPrompt && externalPrompt.trim()) {
      void sendPrompt(externalPrompt);
      onConsumeExternalPrompt?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPrompt]);

  const handleActionDecision = async (msgId: string, action: CopilotProposedAction, approve: boolean) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id !== msgId
          ? m
          : {
              ...m,
              actions: m.actions?.map((a) =>
                a.id !== action.id ? a : { ...a, status: approve ? 'approved' : 'dismissed' }
              ),
            }
      )
    );
    if (!approve) return;

    if (action.actionKind === 'apply_setting') {
      const s = action.payload;
      if (s === 'high-contrast') setTheme('hc-yellow');
      else if (s === 'dark') setTheme('dark');
      else if (s === 'light') setTheme('light');
      else if (s === 'hindi') setLanguage('hi');
      else if (s === 'marathi') setLanguage('mr');
      else if (s === 'english') setLanguage('en');
      else if (s === 'dyslexia') applyPersona('dyslexia');
      else if (s === 'low-vision') applyPersona('low-vision');
      else if (s === 'reading-ruler') updateSettings({ readingRuler: true });
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          role: 'copilot',
          timestamp: Date.now(),
          text: `Applied approved setting: ${action.label}.`,
          explanation: `Executed allowlisted tool "${action.toolId}".`,
        },
      ]);
    } else if (action.actionKind === 'read_aloud') {
      onSpeak(action.payload, 'Accessibility Copilot');
    } else if (action.actionKind === 'navigate_tab') {
      onNavigateSubtab(action.payload === 'graph' ? 'graph' : action.payload === 'study' ? 'study' : 'package');
    } else if (action.actionKind === 'delete_collections') {
      await onDeleteAllCollections();
      setMessages((prev) => [
        ...prev,
        {
          id: `del-${Date.now()}`,
          role: 'copilot',
          timestamp: Date.now(),
          text: 'All local IndexedDB collections and embeddings have been permanently deleted.',
        },
      ]);
    } else if (action.actionKind === 'use_gemini' && geminiApiKey.trim()) {
      setBusy(true);
      try {
        const excerptText = contextSnapshot.chunks
          .slice(0, 8)
          .map((c) => `[${c.fileName || 'Source'} • ¶${c.paragraphNumber}]\n${c.text}`)
          .join('\n\n');
        const ai = await askDocumentWithOptionalGemini(
          geminiApiKey,
          settings.geminiModel,
          excerptText,
          action.payload,
          settings.language
        );
        setMessages((prev) => [
          ...prev,
          {
            id: `gem-${Date.now()}`,
            role: 'copilot',
            timestamp: Date.now(),
            text: ai,
            explanation: `Synthesized via approved external Google Gemini (${settings.geminiModel}) call using untrusted-data delimiters.`,
          },
        ]);
      } catch (err: any) {
        setMessages((prev) => [
          ...prev,
          {
            id: `gemerr-${Date.now()}`,
            role: 'copilot',
            timestamp: Date.now(),
            text: `Optional Gemini request failed (${err?.message || 'error'}). Falling back to local citations.`,
          },
        ]);
      } finally {
        setBusy(false);
      }
    }

    setMessages((prev) =>
      prev.map((m) =>
        m.id !== msgId
          ? m
          : {
              ...m,
              actions: m.actions?.map((a) =>
                a.id !== action.id ? a : { ...a, status: 'executed' }
              ),
            }
      )
    );
  };

  const quickChips = [
    'Summarize my active collection',
    'How do captions help learners?',
    'Help me with my weak topics',
    'Show knowledge graph',
    'Why did you pick these results?',
    'Enable high contrast mode',
  ];

  return (
    <section className="ab-card flex flex-col gap-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-ink">
            <Bot className="h-5 w-5 text-accent" aria-hidden="true" />
            <span>Context-Aware Accessibility Copilot</span>
          </h2>
          <p className="text-xs text-ink-secondary">
            Active context: <strong>{contextSnapshot.collectionName || 'None yet'}</strong> ({contextSnapshot.sourceNames.length} source(s), {contextSnapshot.chunks.length} passage(s))
            {contextSnapshot.weakTopics.length > 0 ? ` • Weak topics: ${contextSnapshot.weakTopics.join(', ')}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMessages((prev) => prev.slice(0, 1))}
          className="touch-target inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-ink-secondary hover:text-danger"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Clear Chat</span>
        </button>
      </div>

      {/* Starter Prompt Chips */}
      <div className="flex flex-wrap gap-1.5">
        {quickChips.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => void sendPrompt(chip)}
            className="rounded-full border border-line bg-elevated px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-accent"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Conversation Timeline */}
      <div
        aria-live="polite"
        className="max-h-[420px] space-y-3 overflow-auto rounded-2xl border border-line bg-elevated p-4"
      >
        {messages.map((m) => (
          <div
            key={m.id}
            className={`min-w-0 break-words rounded-2xl border p-3.5 text-sm ${
              m.role === 'user'
                ? 'ml-auto max-w-[90%] border-accent bg-accent text-accent-ink sm:max-w-[85%]'
                : 'mr-auto max-w-full border-line bg-surface text-ink sm:max-w-[95%]'
            }`}
          >
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold uppercase opacity-80">
              <span>{m.role === 'user' ? 'You' : 'Copilot'}</span>
              <div className="flex items-center gap-2">
                {m.retrievalMode && (
                  <span className="rounded-full border border-current px-2 py-0.5">{m.retrievalMode}</span>
                )}
                {m.role === 'copilot' && (
                  <button
                    type="button"
                    aria-label="Read Copilot message aloud"
                    onClick={() => onSpeak(m.text, 'Copilot')}
                    className="rounded p-0.5 hover:bg-elevated"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>

            {m.explanation && (
              <p className="mt-2 flex items-start gap-1.5 text-[11px] text-ink-muted">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                <span>{m.explanation}</span>
              </p>
            )}

            {m.citations && m.citations.length > 0 && (
              <ul className="mt-2.5 space-y-1.5">
                {m.citations.map((c, idx) => (
                  <li key={idx} className="rounded-xl border border-line bg-elevated p-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-accent">
                      <span>[{c.fileName || 'Source'} • ¶{c.paragraphNumber}]</span>
                      <span className="text-[10px] font-semibold text-ink-muted">
                        RRF: {c.rrfScore} • MMR: {c.diversityAdjustedScore}
                        {c.semanticScore > 0 ? ` • sem: ${c.semanticScore}` : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-ink-secondary">{c.text}</p>
                  </li>
                ))}
              </ul>
            )}

            {m.actions && m.actions.length > 0 && (
              <div className="mt-3 space-y-2">
                {m.actions.map((act) => (
                  <div
                    key={act.id}
                    className={`rounded-xl border p-3 text-xs ${
                      act.sensitive ? 'border-warning bg-warning-soft text-warning' : 'border-accent bg-accent-soft text-ink'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-bold">
                        {act.sensitive ? (
                          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                        )}
                        {act.label}
                      </span>
                      <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
                        {act.toolId} • {act.external ? 'External API' : 'Local'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] opacity-90">{act.rationale}</p>
                    {act.status === 'pending' ? (
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleActionDecision(m.id, act, true)}
                          className="touch-target rounded-lg bg-accent px-3 py-1.5 text-[11px] font-bold text-accent-ink hover:bg-accent-hover"
                        >
                          Approve &amp; Run
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleActionDecision(m.id, act, false)}
                          className="touch-target inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-[11px] font-bold text-ink"
                        >
                          <X className="h-3 w-3" aria-hidden="true" /> Dismiss
                        </button>
                      </div>
                    ) : (
                      <p className="mt-1.5 flex items-center gap-1 font-bold text-ink">
                        <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                        {act.status === 'dismissed' ? 'Dismissed by user' : 'Completed'}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-xs font-semibold text-ink-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-accent" /> Thinking locally…
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className="flex flex-wrap gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          aria-label="Ask Context-Aware Accessibility Copilot"
          placeholder="Ask about your files, weak topics, Knowledge Graph, or request an accessibility setting…"
          className="touch-target min-w-[220px] flex-1 rounded-xl border border-line bg-surface px-3.5 text-sm text-ink"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-45"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span>Send</span>
        </button>
      </form>
    </section>
  );
};
