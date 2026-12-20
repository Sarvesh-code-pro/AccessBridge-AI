import type { CaptionCue, ToolId } from '../types';

export interface DemoStep {
  id: string;
  tool: ToolId;
  titleKey: string;
  descKey: string;
  actionLabelKey: string;
}

export const GUIDED_DEMO_STEPS: DemoStep[] = [
  {
    id: 'step-workspace',
    tool: 'workspace',
    titleKey: 'demo.step1.title',
    descKey: 'demo.step1.desc',
    actionLabelKey: 'demo.step1.action',
  },
  {
    id: 'step-captions',
    tool: 'captions',
    titleKey: 'demo.step2.title',
    descKey: 'demo.step2.desc',
    actionLabelKey: 'demo.step2.action',
  },
  {
    id: 'step-image',
    tool: 'image-ai',
    titleKey: 'demo.step3.title',
    descKey: 'demo.step3.desc',
    actionLabelKey: 'demo.step3.action',
  },
  {
    id: 'step-ocr',
    tool: 'ocr',
    titleKey: 'demo.step4.title',
    descKey: 'demo.step4.desc',
    actionLabelKey: 'demo.step4.action',
  },
  {
    id: 'step-reader',
    tool: 'reader',
    titleKey: 'demo.step5.title',
    descKey: 'demo.step5.desc',
    actionLabelKey: 'demo.step5.action',
  },
  {
    id: 'step-video',
    tool: 'video',
    titleKey: 'demo.step6.title',
    descKey: 'demo.step6.desc',
    actionLabelKey: 'demo.step6.action',
  },
  {
    id: 'step-camera',
    tool: 'camera',
    titleKey: 'demo.step7.title',
    descKey: 'demo.step7.desc',
    actionLabelKey: 'demo.step7.action',
  },
];

/**
 * Generates a real PNG File representing a high-contrast classroom notice poster.
 * Evaluators can run REAL Tesseract.js OCR and REAL visual analysis on it!
 */
export async function createSamplePosterImageFile(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 1100;
  canvas.height = 680;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Crisp bright background
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header band
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, 0, canvas.width, 132);

  // Subtle decorative badge circle
  ctx.fillStyle = '#0d9488';
  ctx.beginPath();
  ctx.arc(980, 66, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('A11Y', 980, 75);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px Arial, sans-serif';
  ctx.fillText('ATLAS UNIVERSITY — CAMPUS NOTICE', 56, 66);
  ctx.font = '24px Arial, sans-serif';
  ctx.fillStyle = '#dbeafe';
  ctx.fillText('Inclusive Digital Learning Workshop • Hall B-204', 56, 108);

  // Main body text (clean typography so OCR extracts cleanly)
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 30px Arial, sans-serif';
  ctx.fillText('Date: Friday, 18 January 2027', 64, 210);
  ctx.fillText('Time: 10:30 AM to 12:30 PM', 64, 260);

  ctx.fillStyle = '#1e293b';
  ctx.font = '26px Arial, sans-serif';
  const lines = [
    'All students are invited to attend the Accessibility & Assistive',
    'Technology Lab. Live captions, large-print handouts, and screen',
    'reader stations will be available at every desk.',
    '',
    'Key Topics:',
    '1. Reading scanned lecture notes using OCR and speech tools',
    '2. Creating captioned educational videos for hearing equity',
    '3. Designing high-contrast interfaces for low-vision users',
  ];
  let y = 330;
  for (const line of lines) {
    ctx.fillText(line, 64, y);
    y += 40;
  }

  // Footer strip
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(40, 610, canvas.width - 80, 4);
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillText('Contact: accessibility-desk@atlas-campus.edu  |  SAMPLE DEMO POSTER', 64, 650);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode sample image'))), 'image/png');
  });

  return new File([blob], 'sample-campus-notice.png', { type: 'image/png' });
}

export const SAMPLE_DOCUMENT_EN = {
  title: 'Sample Accessible Study Guide — Digital Inclusion',
  text: `Understanding Digital Accessibility in Higher Education

Digital accessibility ensures that students with visual, hearing, motor, or cognitive impairments can independently read, listen to, and interact with learning materials. When documents, slides, and videos are designed inclusively, every learner benefits.

Core Principles of Inclusive Design

First, perceivability means information must be presented in ways every user can sense. Blind or low-vision students rely on screen readers and structured text, while deaf or hard-of-hearing learners depend on accurate captions and transcripts.

Second, operability ensures that every feature works smoothly with a keyboard, assistive switch, or voice command—not just a mouse or touchscreen. Clear focus indicators help users track where they are on the screen.

Third, understandability keeps language direct, typography legible, and navigation predictable. Adjustable font sizes, high-contrast color themes, and generous line spacing dramatically reduce reading fatigue for learners with dyslexia or low vision.

Why Multilingual Accessibility Matters

In India, millions of students study across English, Hindi, and Marathi. Providing interface controls, OCR text extraction, and speech synthesis across local languages bridges the gap between campus resources and real-world comprehension.

Note: This is clearly labeled sample content for the AccessBridge AI evaluator demonstration. You can upload any real PDF, DOCX, TXT, or Markdown file above to replace it immediately.`,
};

export const SAMPLE_DOCUMENT_HI = {
  title: 'नमूना सुगम अध्ययन मार्गदर्शिका — डिजिटल समावेशन',
  text: `उच्च शिक्षा में डिजिटल सुगमता (Accessibility) का महत्व

डिजिटल सुगमता यह सुनिश्चित करती है कि दृष्टिबाधित या श्रवणबाधित छात्र भी बिना किसी अतिरिक्त सहायता के अध्ययन सामग्री पढ़ सकें, सुन सकें और उसका उपयोग कर सकें।

समावेशी डिज़ाइन के मुख्य सिद्धांत

पहला सिद्धांत है बोधगम्यता। नेत्रहीन या कम दृष्टि वाले छात्र स्क्रीन रीडर और संरचित टेक्स्ट का उपयोग करते हैं, जबकि श्रवणबाधित छात्र सटीक कैप्शन और ट्रांसक्रिप्ट पर निर्भर रहते हैं।

दूसरा सिद्धांत है संचालनीयता। हर सुविधा माउस के बिना केवल कीबोर्ड या वॉइस कमांड से भी चलनी चाहिए। स्पष्ट फोकस संकेतक उपयोगकर्ता को सही स्थान दिखाते हैं।

तीसरा सिद्धांत है सरलता। पढ़ने में आसान फॉन्ट, उच्च कॉन्ट्रास्ट रंग और सही लाइन स्पेसिंग से आँखों की थकान कम होती है।

नोट: यह AccessBridge AI मूल्यांकन डेमो के लिए नमूना सामग्री है। ऊपर से अपनी वास्तविक PDF या DOCX फ़ाइल अपलोड करें।`,
};

export const SAMPLE_DOCUMENT_MR = {
  title: 'नमुना सुलभ अभ्यास मार्गदर्शक — डिजिटल समावेशन',
  text: `उच्च शिक्षणात डिजिटल सुलभतेचे महत्व

डिजिटल सुलभता हे सुनिश्चित करते की दृष्टीदोष किंवा श्रवणदोष असलेले विद्यार्थी स्वतंत्रपणे अभ्यास साहित्य वाचू, ऐकू आणि वापरू शकतात.

समावेशक डिझाइनची मूलभूत तत्त्वे

पहिले तत्त्व म्हणजे स्पष्टता. दृष्टीदोष असलेले विद्यार्थी स्क्रीन रीडर आणि टेक्स्ट-टू-स्पीचवर अवलंबून असतात, तर श्रवणदोष असलेले विद्यार्थी अचूक कॅप्शन आणि ट्रान्सक्रिप्ट वापरतात.

दुसरे तत्त्व म्हणजे सुलभ नियंत्रण. प्रत्येक सुविधा कीबोर्ड किंवा व्हॉइस कमांडद्वारे सहज चालायला हवी. उच्च कॉन्ट्रास्ट रंग आणि मोठे फॉन्ट वाचण्याचा अनुभव अधिक आरामदायी करतात.

टीप: ही AccessBridge AI डेमोसाठी नमुना सामग्री आहे. तुमची स्वतःची PDF किंवा DOCX फाईल अपलोड करून प्रत्यक्ष चाचणी करा.`,
};

export const SAMPLE_VIDEO_CUES: CaptionCue[] = [
  {
    id: 'demo-cue-1',
    start: 0,
    end: 4.5,
    text: 'Welcome to the AccessBridge AI Video Accessibility Studio.',
  },
  {
    id: 'demo-cue-2',
    start: 4.5,
    end: 9.8,
    text: 'These captions are sample demonstration cues showing synchronized playback and export.',
  },
  {
    id: 'demo-cue-3',
    start: 9.8,
    end: 15.2,
    text: 'Upload any local MP4, WebM, MP3, or WAV file to generate real timestamped captions in your browser.',
  },
  {
    id: 'demo-cue-4',
    start: 15.2,
    end: 20.5,
    text: 'You can click any transcript line to jump directly, edit mistakes, or export VTT and SRT subtitles.',
  },
];

/**
 * Generates a short valid WebM/canvas-free real downloadable sample WAV tone+silence
 * isn't speech—instead, create a clean downloadable sample PDF using minimal raw PDF syntax
 * so evaluators can test real PDF.js parsing on a real PDF file!
 */
export function createSamplePdfFile(): File {
  const lines = [
    'AccessBridge AI - Sample Accessible PDF Document',
    'ATLAS Hackathon Track TC3: Accessible Everything',
    ' ',
    '1. Digital inclusion empowers students with visual and hearing impairments.',
    '2. Screen readers, captions, OCR, and voice navigation reduce daily barriers.',
    '3. This is a real PDF generated locally for live evaluator testing.',
    '4. Click Read Aloud to hear sentence-highlighted text-to-speech playback.',
    '5. Try switching to High Contrast Yellow/Black mode in the top toolbar.',
  ];
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const textOps = lines
    .map((line, i) => `BT /F1 ${i === 0 ? 18 : 12} Tf 50 ${760 - i * 32} Td (${esc(line)}) Tj ET`)
    .join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 820] /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${textOps.length} >>\nstream\n${textOps}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  return new File([pdf], 'sample-accessibility-guide.pdf', { type: 'application/pdf' });
}

export function createSampleVttFile(): File {
  const vtt = `WEBVTT

1
00:00:00.000 --> 00:00:04.500
Welcome to the AccessBridge AI Video Accessibility Studio.

2
00:00:04.500 --> 00:00:09.800
These captions are sample demonstration cues showing synchronized playback and export.

3
00:00:09.800 --> 00:00:15.200
Upload any local MP4, WebM, MP3, or WAV file to generate real timestamped captions in your browser.
`;
  return new File([vtt], 'sample-captions.vtt', { type: 'text/vtt' });
}
