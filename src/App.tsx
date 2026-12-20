import React, { Suspense, lazy } from 'react';
import { Loader2 } from 'lucide-react';
import { AccessibilityProvider } from './context/AccessibilityContext';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { AppShell } from './components/AppShell';
import { WorkspaceHubPage } from './pages/WorkspaceHubPage';

// Lazy-load all studios (keeps startup entry bundle light & fast)
const BridgeAgentPage = lazy(() =>
  import('./pages/BridgeAgentPage').then((m) => ({ default: m.BridgeAgentPage }))
);
const CameraAssistPage = lazy(() =>
  import('./pages/CameraAssistPage').then((m) => ({ default: m.CameraAssistPage }))
);
const LiveCaptionsPage = lazy(() =>
  import('./pages/LiveCaptionsPage').then((m) => ({ default: m.LiveCaptionsPage }))
);
const TtsStudioPage = lazy(() =>
  import('./pages/TtsStudioPage').then((m) => ({ default: m.TtsStudioPage }))
);
const ImageDescriberPage = lazy(() =>
  import('./pages/ImageDescriberPage').then((m) => ({ default: m.ImageDescriberPage }))
);
const OcrScannerPage = lazy(() =>
  import('./pages/OcrScannerPage').then((m) => ({ default: m.OcrScannerPage }))
);
const DocumentReaderPage = lazy(() =>
  import('./pages/DocumentReaderPage').then((m) => ({ default: m.DocumentReaderPage }))
);
const VideoAccessibilityPage = lazy(() =>
  import('./pages/VideoAccessibilityPage').then((m) => ({ default: m.VideoAccessibilityPage }))
);
const HtmlAuditorPage = lazy(() =>
  import('./pages/HtmlAuditorPage').then((m) => ({ default: m.HtmlAuditorPage }))
);

const ToolFallback: React.FC = () => (
  <div
    role="status"
    aria-live="polite"
    className="ab-card flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-2xl p-8 text-sm font-semibold text-ink-secondary"
  >
    <Loader2 className="h-6 w-6 animate-spin text-accent" aria-hidden="true" />
    <span>Loading accessibility studio…</span>
  </div>
);

const ActiveToolView: React.FC = () => {
  const { activeTool } = useWorkspace();

  const view = (() => {
    switch (activeTool) {
      case 'agent':
        return <BridgeAgentPage />;
      case 'camera':
        return <CameraAssistPage />;
      case 'captions':
        return <LiveCaptionsPage />;
      case 'tts':
        return <TtsStudioPage />;
      case 'image-ai':
        return <ImageDescriberPage />;
      case 'ocr':
        return <OcrScannerPage />;
      case 'reader':
        return <DocumentReaderPage />;
      case 'video':
        return <VideoAccessibilityPage />;
      case 'auditor':
        return <HtmlAuditorPage />;
      case 'workspace':
      default:
        return <WorkspaceHubPage />;
    }
  })();

  return <Suspense fallback={<ToolFallback />}>{view}</Suspense>;
};

export function App() {
  return (
    <AccessibilityProvider>
      <WorkspaceProvider>
        <AppShell>
          <ActiveToolView />
        </AppShell>
      </WorkspaceProvider>
    </AccessibilityProvider>
  );
}

export default App;
