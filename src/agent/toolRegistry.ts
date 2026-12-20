export type AgentToolId =
  | 'inspect_file'
  | 'extract_document'
  | 'run_ocr'
  | 'describe_image'
  | 'detect_objects'
  | 'transcribe_media'
  | 'summarize_text'
  | 'retrieve_and_answer'
  | 'generate_quiz'
  | 'export_accessible_html'
  | 'export_subtitles'
  | 'audit_html_export'
  | 'read_aloud'
  | 'apply_accessibility_setting'
  | 'index_collection'
  | 'build_learning_package';

export interface AgentToolSpec {
  id: AgentToolId;
  label: string;
  description: string;
  requiresFileKinds?: ('document' | 'image' | 'video' | 'audio' | 'subtitle' | 'text' | 'html')[];
  canUseExternalApi?: boolean;
  parameters: Record<string, { type: 'string'; description: string; enum?: string[] }>;
}

/**
 * Strict allowlist of typed tools executable by the Bridge Agent.
 * The agent can NEVER execute arbitrary code or unregistered function names.
 */
export const AGENT_TOOL_REGISTRY: Record<AgentToolId, AgentToolSpec> = {
  inspect_file: {
    id: 'inspect_file',
    label: 'Inspect File',
    description: 'Detect uploaded file MIME type, size, category, and recommended studios.',
    parameters: {},
  },
  extract_document: {
    id: 'extract_document',
    label: 'Extract Document Text',
    description: 'Parse PDF (with automatic scanned-PDF detection), DOCX, TXT, MD, or VTT text locally.',
    requiresFileKinds: ['document', 'text', 'subtitle', 'html'],
    parameters: {},
  },
  run_ocr: {
    id: 'run_ocr',
    label: 'Run Multilingual OCR',
    description: 'Extract printed EN/HI/MR text from an image or scanned PDF using Tesseract.js with noise cleanup.',
    requiresFileKinds: ['image', 'document'],
    parameters: {
      language: { type: 'string', description: 'Tesseract pack', enum: ['eng', 'hin', 'mar', 'eng+hin', 'eng+mar'] },
    },
  },
  describe_image: {
    id: 'describe_image',
    label: 'Describe Image Scene',
    description: 'Generate scene summary and visual accessibility metrics using local Vision AI + Canvas CV (or optional Gemini).',
    requiresFileKinds: ['image'],
    canUseExternalApi: true,
    parameters: {},
  },
  detect_objects: {
    id: 'detect_objects',
    label: 'Detect Visible Objects',
    description: 'Run local YOLOS-tiny object detection to identify common objects and left/center/right positions.',
    requiresFileKinds: ['image'],
    parameters: {},
  },
  transcribe_media: {
    id: 'transcribe_media',
    label: 'Transcribe Media (Whisper)',
    description: 'Resample uploaded audio/video to 16 kHz mono and transcribe with local Whisper Tiny ONNX.',
    requiresFileKinds: ['video', 'audio', 'subtitle'],
    parameters: {},
  },
  summarize_text: {
    id: 'summarize_text',
    label: 'Summarize & Score Readability',
    description: 'Generate extractive bullet summary, readability score, grade level, and key topics offline.',
    parameters: {},
  },
  retrieve_and_answer: {
    id: 'retrieve_and_answer',
    label: 'Grounded Document Q&A',
    description: 'Answer a question using exact grounded source paragraphs (hybrid semantic/lexical or optional Gemini RAG).',
    canUseExternalApi: true,
    parameters: {
      question: { type: 'string', description: 'Question grounded in the document text.' },
    },
  },
  generate_quiz: {
    id: 'generate_quiz',
    label: 'Generate Revision Questions',
    description: 'Create grounded study/revision questions directly from source document sentences.',
    parameters: {},
  },
  export_accessible_html: {
    id: 'export_accessible_html',
    label: 'Build Accessible HTML5',
    description: 'Generate standalone semantic, XSS-escaped, screen-reader-friendly HTML5 export.',
    parameters: {},
  },
  export_subtitles: {
    id: 'export_subtitles',
    label: 'Export VTT / SRT Subtitles',
    description: 'Serialize timestamped caption cues into downloadable WebVTT and SRT strings.',
    parameters: {},
  },
  audit_html_export: {
    id: 'audit_html_export',
    label: 'Audit HTML with axe-core',
    description: 'Run automated DOM/ARIA accessibility audit safely inside a script-disabled sandboxed iframe.',
    parameters: {},
  },
  read_aloud: {
    id: 'read_aloud',
    label: 'Read Result Aloud',
    description: 'Speak the active summary, report, or answer using browser Speech Synthesis.',
    parameters: {},
  },
  apply_accessibility_setting: {
    id: 'apply_accessibility_setting',
    label: 'Apply Accessibility Setting',
    description: 'Change theme, language, profile, or reading ruler explicitly requested by user.',
    parameters: {
      setting: {
        type: 'string',
        description: 'Setting action to apply',
        enum: ['high-contrast', 'dark', 'light', 'hindi', 'marathi', 'english', 'dyslexia', 'low-vision', 'reading-ruler'],
      },
    },
  },
  index_collection: {
    id: 'index_collection',
    label: 'Index Multi-File Collection',
    description: 'Chunk multiple processed sources and persist semantic (multilingual-e5-small) or lexical vectors in IndexedDB.',
    parameters: {},
  },
  build_learning_package: {
    id: 'build_learning_package',
    label: 'Build Accessible Learning Package',
    description: 'Compile summary, concepts, flashcards, source-grounded quiz, transcripts, audit report, and ZIP exports.',
    parameters: {},
  },
};

export const ALLOWLISTED_TOOL_IDS = Object.keys(AGENT_TOOL_REGISTRY) as AgentToolId[];

export function isAllowlistedTool(name: string): name is AgentToolId {
  return Object.prototype.hasOwnProperty.call(AGENT_TOOL_REGISTRY, name);
}

/**
 * Generates Gemini REST functionDeclarations strictly from the allowlisted registry.
 */
export function buildGeminiFunctionDeclarations() {
  return ALLOWLISTED_TOOL_IDS.map((id) => {
    const spec = AGENT_TOOL_REGISTRY[id];
    return {
      name: spec.id,
      description: spec.description,
      parameters: {
        type: 'OBJECT',
        properties: spec.parameters,
      },
    };
  });
}
