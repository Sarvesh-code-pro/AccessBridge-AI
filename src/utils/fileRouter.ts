import type { ContentKind, FileInspection, RouteRecommendation } from '../types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export function classifyContent(file: { name: string; type?: string }): ContentKind {
  const ext = getExtension(file.name);
  const mime = (file.type || '').toLowerCase();

  if (['vtt', 'srt'].includes(ext)) return 'subtitle';
  if (
    mime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'].includes(ext)
  ) {
    return 'image';
  }
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'm4v', 'ogv'].includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac'].includes(ext)) {
    return 'audio';
  }
  if (
    mime === 'application/pdf' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ['pdf', 'docx'].includes(ext)
  ) {
    return 'document';
  }
  if (['html', 'htm'].includes(ext) || mime === 'text/html') return 'html';
  if (mime.startsWith('text/') || ['txt', 'md', 'csv', 'log', 'json'].includes(ext)) {
    return 'text';
  }
  return 'unknown';
}

export function inspectFile(file: File): FileInspection {
  const kind = classifyContent(file);
  const extension = getExtension(file.name);

  let recommendations: RouteRecommendation[] = [];

  switch (kind) {
    case 'document':
      recommendations = [
        { tool: 'reader', score: 98, reasonKey: 'rec.readerDoc', primary: true },
        { tool: 'tts', score: 85, reasonKey: 'rec.ttsDoc' },
        { tool: 'ocr', score: 65, reasonKey: 'rec.ocrScanned' },
      ];
      break;
    case 'html':
      recommendations = [
        { tool: 'auditor', score: 99, reasonKey: 'rec.auditHtml', primary: true },
        { tool: 'agent', score: 90, reasonKey: 'rec.agentHtml' },
        { tool: 'reader', score: 75, reasonKey: 'rec.readerText' },
      ];
      break;
    case 'text':
      recommendations = [
        { tool: 'reader', score: 95, reasonKey: 'rec.readerText', primary: true },
        { tool: 'tts', score: 90, reasonKey: 'rec.ttsText' },
      ];
      break;
    case 'image':
      recommendations = [
        { tool: 'image-ai', score: 96, reasonKey: 'rec.imageDescribe', primary: true },
        { tool: 'ocr', score: 92, reasonKey: 'rec.ocrImage' },
        { tool: 'reader', score: 60, reasonKey: 'rec.readerAfterOcr' },
      ];
      break;
    case 'video':
      recommendations = [
        { tool: 'video', score: 99, reasonKey: 'rec.videoCaptions', primary: true },
        { tool: 'captions', score: 62, reasonKey: 'rec.captionsLive' },
      ];
      break;
    case 'audio':
      recommendations = [
        { tool: 'video', score: 96, reasonKey: 'rec.audioTranscribe', primary: true },
        { tool: 'captions', score: 60, reasonKey: 'rec.captionsLive' },
      ];
      break;
    case 'subtitle':
      recommendations = [
        { tool: 'video', score: 95, reasonKey: 'rec.subtitleAttach', primary: true },
        { tool: 'reader', score: 80, reasonKey: 'rec.subtitleRead' },
      ];
      break;
    default:
      recommendations = [
        { tool: 'reader', score: 50, reasonKey: 'rec.fallbackReader', primary: true },
        { tool: 'tts', score: 45, reasonKey: 'rec.fallbackTts' },
      ];
  }

  return {
    kind,
    fileName: file.name,
    sizeBytes: file.size,
    sizeLabel: formatBytes(file.size),
    mimeType: file.type || 'application/octet-stream',
    extension,
    recommendations,
  };
}

export const SUPPORTED_ACCEPT =
  '.pdf,.docx,.txt,.md,.csv,.html,.png,.jpg,.jpeg,.webp,.bmp,.gif,.mp4,.webm,.mov,.mp3,.wav,.m4a,.ogg,.vtt,.srt';
