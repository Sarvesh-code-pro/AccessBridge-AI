import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileCode2,
  Loader2,
  ShieldAlert,
  Sparkles,
  Upload,
} from 'lucide-react';
import { ProcessingDisclosure } from '../components/ProcessingDisclosure';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { buildAccessibleDocumentHtml } from '../utils/accessibleExport';
import {
  formatAuditReportText,
  runAxeAuditOnHtml,
  type HtmlAuditReport,
} from '../utils/htmlAuditor';
import { downloadTextFile } from '../utils/subtitleFormat';

const SAMPLE_INACCESSIBLE_HTML = `<!doctype html>
<html>
<head><title></title></head>
<body>
  <div style="font-size:24px">Campus Event</div>
  <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7">
  <form>
    <input type="text" placeholder="Your email">
    <button></button>
  </form>
  <p style="color:#94a3b8;background:#e2e8f0">Low contrast notice text</p>
</body>
</html>`;

export const HtmlAuditorPage: React.FC = () => {
  const { settings, announce } = useAccessibility();
  const { incomingPayload, clearIncomingPayload, showToast } = useWorkspace();

  const [htmlInput, setHtmlInput] = useState('');
  const [sourceLabel, setSourceLabel] = useState('Pasted HTML');
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<HtmlAuditReport | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!incomingPayload) return;
    if (incomingPayload.text && incomingPayload.kind === 'html') {
      setHtmlInput(incomingPayload.text);
      setSourceLabel(incomingPayload.fileName);
      clearIncomingPayload();
    } else if (incomingPayload.file && incomingPayload.kind === 'html') {
      incomingPayload.file
        .text()
        .then((txt) => {
          setHtmlInput(txt);
          setSourceLabel(incomingPayload.fileName);
        })
        .catch(() => {});
      clearIncomingPayload();
    }
  }, [incomingPayload, clearIncomingPayload]);

  const handleAudit = async (htmlOverride?: string, labelOverride?: string) => {
    const targetHtml = (htmlOverride ?? htmlInput).trim();
    const label = labelOverride ?? sourceLabel;
    if (!targetHtml) {
      setErrorMsg('Paste HTML markup, upload an .html file, or load a sample first.');
      return;
    }
    setRunning(true);
    setErrorMsg(null);
    setReport(null);
    try {
      const res = await runAxeAuditOnHtml(targetHtml, label);
      setReport(res);
      announce(`Audit finished: ${res.violationCount} violations found, ${res.passCount} rules passed.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'axe-core audit failed.');
    } finally {
      setRunning(false);
    }
  };

  const loadCleanSelfExport = () => {
    const exported = buildAccessibleDocumentHtml({
      title: 'AccessBridge AI — Sample Clean Export',
      text: 'Inclusive Digital Accessibility\n\nThis document was generated locally using AccessBridge AI Accessible HTML5 Export.\n\nIt includes semantic landmarks, a skip link, proper heading hierarchy, language attributes, and print styles.',
      lang: settings.language,
      sourceNote: 'AccessBridge AI Export Self-Audit',
      summaryBullets: ['Semantic landmarks and headings preserved.', 'XSS-safe escaped HTML5 output.'],
    });
    setHtmlInput(exported);
    setSourceLabel('AccessBridge AI Clean Export');
    void handleAudit(exported, 'AccessBridge AI Clean Export');
  };

  const loadIntentionalViolations = () => {
    setHtmlInput(SAMPLE_INACCESSIBLE_HTML);
    setSourceLabel('DEMO SAMPLE — Inaccessible HTML');
    void handleAudit(SAMPLE_INACCESSIBLE_HTML, 'DEMO SAMPLE — Inaccessible HTML');
  };

  return (
    <div className="space-y-6">
      <header>
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <ProcessingDisclosure mode="local" detail="Isolated Sandbox • Zero Scripts • axe-core" />
          <span className="rounded-full border border-line bg-elevated px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
            DOM / ARIA / WCAG Automated Auditor
          </span>
        </div>
        <h1 className="font-display text-2xl font-extrabold text-ink sm:text-3xl">
          HTML Accessibility Auditor
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-secondary">
          Run industry-standard <strong>axe-core</strong> checks on pasted or uploaded HTML inside a script-disabled, CSP-isolated sandboxed iframe—or audit AccessBridge AI&apos;s own Accessible HTML5 exports directly.
        </p>
      </header>

      <section className="ab-card flex flex-wrap items-center gap-2.5 rounded-2xl p-5">
        <label className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-ink hover:bg-accent-hover">
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>Upload .HTML</span>
          <input
            type="file"
            accept=".html,.htm,text/html"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              f.text().then((txt) => {
                setHtmlInput(txt);
                setSourceLabel(f.name);
              });
            }}
          />
        </label>

        <button
          type="button"
          onClick={loadCleanSelfExport}
          className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-success bg-success-soft px-4 py-2.5 text-sm font-bold text-success"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>Self-Audit Our Clean Export</span>
        </button>

        <button
          type="button"
          onClick={loadIntentionalViolations}
          className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-elevated px-4 py-2.5 text-sm font-bold text-ink hover:border-accent"
        >
          <Sparkles className="h-4 w-4 text-accent" />
          <span>Test Inaccessible Sample</span>
        </button>
      </section>

      {errorMsg && (
        <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-danger bg-danger-soft p-4 text-sm text-danger">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{errorMsg}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="ab-card flex flex-col gap-3 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-ink">{sourceLabel}</h2>
            <span className="font-mono text-xs text-ink-muted">{htmlInput.length} chars</span>
          </div>
          <textarea
            value={htmlInput}
            onChange={(e) => {
              setHtmlInput(e.target.value);
              setSourceLabel('Pasted HTML');
            }}
            rows={14}
            aria-label="HTML markup to audit"
            placeholder="Paste any HTML snippet or full document here to run an isolated axe-core audit…"
            className="min-h-[280px] flex-1 rounded-xl border border-line bg-surface p-3.5 font-mono text-xs text-ink"
          />
          <button
            type="button"
            disabled={!htmlInput.trim() || running}
            onClick={() => void handleAudit()}
            className="touch-target inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-45"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCode2 className="h-4 w-4" />}
            <span>{running ? 'Running axe-core Audit…' : 'Run Automated Audit'}</span>
          </button>
        </section>

        <section className="ab-card flex flex-col gap-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-ink">Audit Findings</h2>
            {report && (
              <button
                type="button"
                onClick={() => {
                  downloadTextFile('accessibility-audit-report.txt', formatAuditReportText(report));
                  showToast('Downloaded audit report.');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-elevated"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Report</span>
              </button>
            )}
          </div>

          {!report ? (
            <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-dashed border-line bg-elevated p-6 text-center text-sm text-ink-muted">
              Run an audit to inspect categorized violations, failing selectors, and remediation guidance.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-xl border border-danger bg-danger-soft p-2.5">
                  <div className="text-danger">Critical</div>
                  <div className="font-mono text-lg font-extrabold text-danger">{report.countsByImpact.critical}</div>
                </div>
                <div className="rounded-xl border border-warning bg-warning-soft p-2.5">
                  <div className="text-warning">Serious</div>
                  <div className="font-mono text-lg font-extrabold text-warning">{report.countsByImpact.serious}</div>
                </div>
                <div className="rounded-xl border border-line bg-elevated p-2.5">
                  <div className="text-ink-muted">Passed Rules</div>
                  <div className="font-mono text-lg font-extrabold text-success">{report.passCount}</div>
                </div>
                <div className="rounded-xl border border-line bg-elevated p-2.5">
                  <div className="text-ink-muted">Manual Review</div>
                  <div className="font-mono text-lg font-extrabold text-ink">{report.incompleteCount}</div>
                </div>
              </div>

              <p className="rounded-xl border border-line bg-elevated p-3 text-[11px] leading-relaxed text-ink-muted">
                {report.note}
              </p>

              {report.violations.length === 0 ? (
                <div className="flex items-center gap-2 rounded-xl border border-success bg-success-soft p-4 text-sm font-bold text-success">
                  <CheckCircle2 className="h-5 w-5" />
                  <span>0 automated violations detected in this isolated DOM!</span>
                </div>
              ) : (
                <ul className="max-h-[380px] space-y-3 overflow-y-auto pr-1">
                  {report.violations.map((v) => (
                    <li key={v.id} className="space-y-1.5 rounded-xl border border-line bg-elevated p-3.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            v.impact === 'critical' || v.impact === 'serious'
                              ? 'bg-danger-soft text-danger border border-danger'
                              : 'bg-warning-soft text-warning border border-warning'
                          }`}
                        >
                          <ShieldAlert className="mr-1 inline h-3 w-3" />
                          {v.impact}
                        </span>
                        <strong className="text-sm text-ink">{v.help}</strong>
                      </div>
                      <p className="text-ink-secondary">{v.description}</p>
                      <div className="font-mono text-[10px] text-ink-muted">
                        Rule: {v.id} • {v.tags.join(', ')}
                      </div>
                      {v.nodes.slice(0, 2).map((n, idx) => (
                        <div key={idx} className="rounded-lg border border-line bg-surface p-2">
                          <div className="font-mono font-bold text-accent">{n.target}</div>
                          {n.failureSummary && <div className="mt-0.5 text-ink-muted">{n.failureSummary}</div>}
                        </div>
                      ))}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
