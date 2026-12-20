import type { DetectedObject } from '../types';

export interface MlProgressEvent {
  stage: string;
  message: string;
  progress?: number;
  loadedMB?: number;
  totalMB?: number;
  file?: string;
}

type PendingTask = {
  resolve: (value: any) => void;
  reject: (err: Error) => void;
  onProgress?: (ev: MlProgressEvent) => void;
};

let workerInstance: Worker | null = null;
const pendingTasks = new Map<string, PendingTask>();

function toMB(bytes?: number): number | undefined {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return undefined;
  return Number((bytes / (1024 * 1024)).toFixed(1));
}

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('../workers/mlWorker.ts', import.meta.url), {
      type: 'module',
    });
    workerInstance.addEventListener('message', (event: MessageEvent) => {
      const { type, requestId, result, error, stage, message, progress, loadedBytes, totalBytes, file } =
        event.data || {};
      const task = pendingTasks.get(requestId);
      if (!task) return;

      if (type === 'progress') {
        task.onProgress?.({
          stage,
          message,
          progress,
          loadedMB: toMB(loadedBytes),
          totalMB: toMB(totalBytes),
          file,
        });
      } else if (type === 'result') {
        pendingTasks.delete(requestId);
        task.resolve(result);
      } else if (type === 'error') {
        pendingTasks.delete(requestId);
        task.reject(new Error(error || 'Local AI worker failed.'));
      }
    });
    workerInstance.addEventListener('error', (event) => {
      pendingTasks.forEach((task) => {
        task.reject(new Error(event.message || 'Local AI worker encountered an error.'));
      });
      pendingTasks.clear();
      workerInstance?.terminate();
      workerInstance = null;
    });
  }
  return workerInstance;
}

export function cancelActiveMlTasks(reason = 'Operation cancelled by user.'): void {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  pendingTasks.forEach((task) => {
    task.reject(new Error(reason));
  });
  pendingTasks.clear();
}

export function formatMlProgress(ev: MlProgressEvent): string {
  const bytesText =
    ev.loadedMB !== undefined && ev.totalMB !== undefined
      ? ` (${ev.loadedMB} / ${ev.totalMB} MB)`
      : ev.progress !== undefined
        ? ` (${ev.progress}%)`
        : '';
  return `${ev.message}${bytesText}`;
}

export type PreloadableModel = 'captioner' | 'whisper' | 'embeddings' | 'detector';

export function preloadLocalModel(
  model: PreloadableModel,
  onProgress?: (ev: MlProgressEvent) => void
): Promise<{ ready: boolean; model: string }> {
  const msgMap: Record<PreloadableModel, string> = {
    captioner: 'preload-captioner',
    whisper: 'preload-whisper',
    embeddings: 'preload-embeddings',
    detector: 'preload-detector',
  };
  return new Promise((resolve, reject) => {
    const requestId = `pre-${model}-${Date.now()}`;
    pendingTasks.set(requestId, { resolve, reject, onProgress });
    try {
      getWorker().postMessage({ type: msgMap[model], requestId });
    } catch (err: any) {
      pendingTasks.delete(requestId);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export function runLocalImageCaption(
  imageUrl: string,
  onProgress?: (ev: MlProgressEvent) => void
): Promise<{ caption: string }> {
  return new Promise((resolve, reject) => {
    const requestId = `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    pendingTasks.set(requestId, { resolve, reject, onProgress });
    try {
      getWorker().postMessage({
        type: 'caption-image',
        requestId,
        payload: { imageUrl },
      });
    } catch (err: any) {
      pendingTasks.delete(requestId);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export interface WhisperChunk {
  text: string;
  timestamp: [number | null, number | null];
}

export function runLocalWhisperTranscription(
  audio: Float32Array,
  language: 'en' | 'hi' | 'mr',
  onProgress?: (ev: MlProgressEvent) => void
): Promise<{ text: string; chunks: WhisperChunk[] }> {
  return new Promise((resolve, reject) => {
    const requestId = `vid-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    pendingTasks.set(requestId, { resolve, reject, onProgress });
    try {
      getWorker().postMessage(
        {
          type: 'transcribe-audio',
          requestId,
          payload: { audio, language },
        },
        [audio.buffer]
      );
    } catch (err: any) {
      pendingTasks.delete(requestId);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

/**
 * Computes normalized multilingual embeddings using Xenova/multilingual-e5-small.
 * Callers MUST prefix passages with "passage: " and queries with "query: ".
 */
export function runLocalEmbeddings(
  texts: string[],
  onProgress?: (ev: MlProgressEvent) => void
): Promise<{ vectors: number[][] }> {
  return new Promise((resolve, reject) => {
    const requestId = `emb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    pendingTasks.set(requestId, { resolve, reject, onProgress });
    try {
      getWorker().postMessage({
        type: 'embed-texts',
        requestId,
        payload: { texts },
      });
    } catch (err: any) {
      pendingTasks.delete(requestId);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

/**
 * Detects visible COCO objects using Xenova/yolos-tiny inside the existing ONNX worker.
 */
export function runLocalObjectDetection(
  imageUrl: string,
  threshold = 0.45,
  onProgress?: (ev: MlProgressEvent) => void
): Promise<{ detections: DetectedObject[] }> {
  return new Promise((resolve, reject) => {
    const requestId = `det-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    pendingTasks.set(requestId, { resolve, reject, onProgress });
    try {
      getWorker().postMessage({
        type: 'detect-objects',
        requestId,
        payload: { imageUrl, threshold },
      });
    } catch (err: any) {
      pendingTasks.delete(requestId);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  }).then((res: any) => {
    const raw = Array.isArray(res?.detections) ? res.detections : [];
    const enriched: DetectedObject[] = raw.map((d: any) => {
      const xmin = Number(d.box?.xmin ?? 0);
      const xmax = Number(d.box?.xmax ?? 0);
      const centerX = (xmin + xmax) / 2;
      const position: DetectedObject['position'] =
        centerX < 0.36 ? 'left' : centerX > 0.64 ? 'right' : 'center';
      return {
        label: String(d.label || 'object'),
        score: Number(d.score || 0),
        box: {
          xmin,
          ymin: Number(d.box?.ymin ?? 0),
          xmax,
          ymax: Number(d.box?.ymax ?? 0),
        },
        position,
      };
    });
    return { detections: enriched };
  });
}
