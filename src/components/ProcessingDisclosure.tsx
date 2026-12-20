import React from 'react';
import { Cloud, ShieldCheck } from 'lucide-react';

interface ProcessingDisclosureProps {
  mode: 'local' | 'external';
  detail?: string;
}

export const ProcessingDisclosure: React.FC<ProcessingDisclosureProps> = ({ mode, detail }) => {
  if (mode === 'external') {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-warning bg-warning-soft px-2.5 py-0.5 text-[11px] font-bold text-warning"
        title={detail || 'When active, this request sends content directly from your browser to the Google Gemini API using your optional key.'}
      >
        <Cloud className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{detail || 'External API: Google Gemini (Optional Key Active)'}</span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-success bg-success-soft px-2.5 py-0.5 text-[11px] font-bold text-success"
      title={detail || 'Processed locally inside your browser. No files are uploaded to an application server.'}
    >
      <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{detail || 'Local On-Device Processing'}</span>
    </span>
  );
};
