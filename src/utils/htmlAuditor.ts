import type { Result as AxeResult } from 'axe-core';

export interface AuditViolationItem {
  id: string;
  impact: 'critical' | 'serious' | 'moderate' | 'minor';
  help: string;
  description: string;
  helpUrl: string;
  tags: string[];
  nodes: { target: string; html: string; failureSummary: string }[];
}

export interface HtmlAuditReport {
  timestamp: number;
  sourceLabel: string;
  violationCount: number;
  passCount: number;
  incompleteCount: number;
  countsByImpact: Record<'critical' | 'serious' | 'moderate' | 'minor', number>;
  violations: AuditViolationItem[];
  note: string;
}

const STRICT_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src 'none'; script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none';";

/**
 * Strips untrusted scripts, inline event handlers, existing CSP/refresh meta tags,
 * javascript: URLs, and embeds, then injects a strict CSP meta tag.
 */
export function prepareIsolatedAuditHtml(rawHtml: string, scriptNonce?: string): string {
  const cspValue = scriptNonce
    ? `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src 'none'; script-src 'nonce-${scriptNonce}'; connect-src 'none'; frame-src 'none'; object-src 'none';`
    : STRICT_CSP;
  const cspTag = `<meta http-equiv="Content-Security-Policy" content="${cspValue}">`;

  let safe = rawHtml
    // Strip all <script> tags defensively
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    // Strip untrusted <meta http-equiv=...> (prevents overriding our CSP or triggering refresh)
    .replace(/<meta\b[^>]*http-equiv\s*=[^>]*>/gi, '')
    // Strip <base>, <object>, <embed>, <applet>, <iframe>
    .replace(/<(base|object|embed|applet)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(base|object|embed|applet)\b[^>]*\/?>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    // Strip inline event handler attributes like onclick=, onerror=, onload=
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // Neutralize javascript: URLs
    .replace(/(href|src|action)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');

  const hasHtmlTag = /<html[\s>]/i.test(safe);
  if (!hasHtmlTag) {
    safe = `<!doctype html><html lang="en"><head><meta charset="utf-8">${cspTag}<title>Audited Snippet</title></head><body>${safe}</body></html>`;
  } else if (/<head[\s>]/i.test(safe)) {
    safe = safe.replace(/<head([^>]*)>/i, `<head$1>${cspTag}`);
  } else {
    safe = safe.replace(/<html([^>]*)>/i, `<html$1><head>${cspTag}</head>`);
  }

  return safe;
}

function makeNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Runs industry-standard axe-core against supplied HTML inside a maximally
 * isolated opaque-origin `<iframe sandbox="allow-scripts">` (NO allow-same-origin,
 * so the iframe CANNOT access parent DOM, localStorage, sessionStorage, or cookies).
 *
 * All untrusted scripts, inline handlers, javascript: URLs, and external requests
 * are stripped and blocked via a random-nonce CSP. ONLY the trusted bundled
 * axe-core source runs inside the frame and posts structured JSON results back.
 */
export async function runAxeAuditOnHtml(
  rawHtml: string,
  sourceLabel = 'Supplied HTML'
): Promise<HtmlAuditReport> {
  // Lazy-load official unmodified axe.min.js raw source so Rollup never alters its internals
  const { default: axeRawSource } = await import('axe-core/axe.min.js?raw');
  const nonce = makeNonce();
  const auditToken = makeNonce();
  const prepared = prepareIsolatedAuditHtml(rawHtml, nonce);

  const runnerScript = `
    (async () => {
      try {
        if (!window.axe || typeof window.axe.run !== 'function') {
          throw new Error('axe-core failed to initialize inside isolated sandbox.');
        }
        const results = await window.axe.run(document, {
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']
          }
        });
        parent.postMessage({
          type: 'accessbridge-axe-result',
          token: '${auditToken}',
          results: {
            violations: results.violations,
            passesCount: results.passes ? results.passes.length : 0,
            incompleteCount: results.incomplete ? results.incomplete.length : 0
          }
        }, '*');
      } catch (err) {
        parent.postMessage({
          type: 'accessbridge-axe-error',
          token: '${auditToken}',
          error: err && err.message ? err.message : String(err)
        }, '*');
      }
    })();
  `;

  // Escape </script inside axe.min.js defensively
  const safeAxeSource = axeRawSource.replace(/<\/script/gi, '<\\/script');
  const bootstrapHtml = `${prepared}<script nonce="${nonce}">${safeAxeSource}</script><script nonce="${nonce}">${runnerScript}</script>`;

  const iframe = document.createElement('iframe');
  // Opaque origin sandbox: NO allow-same-origin, NO allow-forms, NO allow-popups, NO allow-top-navigation
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.setAttribute('title', 'Isolated accessibility audit frame');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText =
    'position:fixed;left:-9999px;top:0;width:1024px;height:768px;border:0;visibility:hidden;';

  try {
    const payload = await new Promise<{
      violations: AxeResult[];
      passesCount: number;
      incompleteCount: number;
    }>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        window.removeEventListener('message', onMsg);
        reject(new Error('Automated audit timed out in isolated sandbox.'));
      }, 12000);

      const onMsg = (event: MessageEvent) => {
        if (event.source !== iframe.contentWindow) return;
        const msg = event.data;
        if (!msg || msg.token !== auditToken) return;
        if (msg.type === 'accessbridge-axe-result') {
          window.clearTimeout(timer);
          window.removeEventListener('message', onMsg);
          resolve(msg.results);
        } else if (msg.type === 'accessbridge-axe-error') {
          window.clearTimeout(timer);
          window.removeEventListener('message', onMsg);
          reject(new Error(msg.error || 'axe-core execution failed inside sandbox.'));
        }
      };

      window.addEventListener('message', onMsg);
      iframe.srcdoc = bootstrapHtml;
      document.body.appendChild(iframe);
    });

    const countsByImpact = { critical: 0, serious: 0, moderate: 0, minor: 0 };
    const violations: AuditViolationItem[] = (payload.violations || []).map((v: AxeResult) => {
      const impact = (v.impact || 'moderate') as AuditViolationItem['impact'];
      if (impact in countsByImpact) countsByImpact[impact] += 1;
      return {
        id: v.id,
        impact,
        help: v.help,
        description: v.description,
        helpUrl: v.helpUrl,
        tags: v.tags || [],
        nodes: (v.nodes || []).slice(0, 6).map((n) => ({
          target: Array.isArray(n.target) ? n.target.join(', ') : String(n.target),
          html: (n.html || '').slice(0, 220),
          failureSummary: n.failureSummary || '',
        })),
      };
    });

    const order: Record<string, number> = { critical: 0, serious: 1, moderate: 2, minor: 3 };
    violations.sort((a, b) => (order[a.impact] ?? 4) - (order[b.impact] ?? 4));

    return {
      timestamp: Date.now(),
      sourceLabel,
      violationCount: violations.length,
      passCount: payload.passesCount || 0,
      incompleteCount: payload.incompleteCount || 0,
      countsByImpact,
      violations,
      note: 'Automated axe-core checks execute inside an opaque-origin sandboxed iframe with random-nonce CSP (untrusted scripts, handlers, and external requests blocked). Automated audits catch DOM/ARIA/markup issues only and do NOT establish full WCAG 2.2 AA compliance.',
    };
  } finally {
    iframe.remove();
  }
}

export function formatAuditReportText(report: HtmlAuditReport): string {
  const lines: string[] = [
    `AccessBridge AI — Automated HTML Accessibility Audit Report`,
    `Source: ${report.sourceLabel}`,
    `Date: ${new Date(report.timestamp).toISOString()}`,
    `Violations: ${report.violationCount} (Critical: ${report.countsByImpact.critical}, Serious: ${report.countsByImpact.serious}, Moderate: ${report.countsByImpact.moderate}, Minor: ${report.countsByImpact.minor})`,
    `Passed Rules: ${report.passCount} | Needs Manual Review: ${report.incompleteCount}`,
    '',
    `Note: ${report.note}`,
    '',
  ];

  if (report.violations.length === 0) {
    lines.push('No automated violations detected by axe-core in the isolated DOM.');
  } else {
    report.violations.forEach((v, i) => {
      lines.push(`${i + 1}. [${v.impact.toUpperCase()}] ${v.help} (${v.id})`);
      lines.push(`   Details: ${v.description}`);
      lines.push(`   Tags: ${v.tags.join(', ')}`);
      lines.push(`   Guide: ${v.helpUrl}`);
      v.nodes.forEach((n) => {
        lines.push(`   - Target: ${n.target}`);
        if (n.failureSummary) lines.push(`     Fix: ${n.failureSummary.replace(/\n+/g, ' ')}`);
      });
      lines.push('');
    });
  }
  return lines.join('\n');
}
