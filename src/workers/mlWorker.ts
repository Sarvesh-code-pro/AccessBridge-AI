/* eslint-disable no-restricted-globals */
import { env, pipeline } from '@xenova/transformers';

// Fetch quantized ONNX weights over HTTPS from Hugging Face Hub and cache via Browser Cache API
env.allowLocalModels = false;
env.useBrowserCache = true;

let captionerPromise: Promise<any> | null = null;
let whisperPromise: Promise<any> | null = null;
let embedderPromise: Promise<any> | null = null;
let detectorPromise: Promise<any> | null = null;

function postProgress(
  requestId: string,
  stage: string,
  message: string,
  progress?: number,
  loadedBytes?: number,
  totalBytes?: number,
  file?: string
) {
  self.postMessage({
    type: 'progress',
    requestId,
    stage,
    message,
    progress,
    loadedBytes,
    totalBytes,
    file,
  });
}

function makeProgressCallback(requestId: string, label: string) {
  return (info: any) => {
    if (info?.status === 'progress' && typeof info.progress === 'number') {
      const loaded = typeof info.loaded === 'number' ? info.loaded : undefined;
      const total = typeof info.total === 'number' ? info.total : undefined;
      postProgress(
        requestId,
        'downloading',
        `Downloading ${label}: ${info.file || 'weights'}`,
        Math.round(info.progress),
        loaded,
        total,
        info.file
      );
    }
  };
}

async function getCaptioner(requestId: string) {
  if (!captionerPromise) {
    postProgress(
      requestId,
      'loading',
      'Preparing local Vision AI (vit-gpt2, ~151 MB observed first run, cached afterwards)…',
      3
    );
    captionerPromise = pipeline('image-to-text', 'Xenova/vit-gpt2-image-captioning', {
      progress_callback: makeProgressCallback(requestId, 'Vision AI'),
    }).catch((err: any) => {
      captionerPromise = null;
      throw err;
    });
  }
  return captionerPromise;
}

async function getWhisper(requestId: string) {
  if (!whisperPromise) {
    postProgress(
      requestId,
      'loading',
      'Preparing local Whisper Tiny AI (~75 MB first run, cached afterwards)…',
      3
    );
    whisperPromise = pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', {
      progress_callback: makeProgressCallback(requestId, 'Whisper AI'),
    }).catch((err: any) => {
      whisperPromise = null;
      throw err;
    });
  }
  return whisperPromise;
}

async function getEmbedder(requestId: string) {
  if (!embedderPromise) {
    postProgress(
      requestId,
      'loading',
      'Preparing Multilingual Embeddings (multilingual-e5-small, ~118 MB first run, cached afterwards)…',
      3
    );
    embedderPromise = pipeline('feature-extraction', 'Xenova/multilingual-e5-small', {
      progress_callback: makeProgressCallback(requestId, 'Embeddings'),
    }).catch((err: any) => {
      embedderPromise = null;
      throw err;
    });
  }
  return embedderPromise;
}

async function getDetector(requestId: string) {
  if (!detectorPromise) {
    postProgress(
      requestId,
      'loading',
      'Preparing Object Detection (yolos-tiny, ~28 MB first run, cached afterwards)…',
      3
    );
    detectorPromise = pipeline('object-detection', 'Xenova/yolos-tiny', {
      progress_callback: makeProgressCallback(requestId, 'Object Detector'),
    }).catch((err: any) => {
      detectorPromise = null;
      throw err;
    });
  }
  return detectorPromise;
}

self.addEventListener('message', async (event: MessageEvent) => {
  const { type, requestId, payload } = event.data || {};

  try {
    if (type === 'preload-captioner') {
      await getCaptioner(requestId);
      self.postMessage({ type: 'result', requestId, result: { ready: true, model: 'vit-gpt2' } });
    } else if (type === 'preload-whisper') {
      await getWhisper(requestId);
      self.postMessage({ type: 'result', requestId, result: { ready: true, model: 'whisper-tiny' } });
    } else if (type === 'preload-embeddings') {
      await getEmbedder(requestId);
      self.postMessage({ type: 'result', requestId, result: { ready: true, model: 'multilingual-e5-small' } });
    } else if (type === 'preload-detector') {
      await getDetector(requestId);
      self.postMessage({ type: 'result', requestId, result: { ready: true, model: 'yolos-tiny' } });
    } else if (type === 'caption-image') {
      const captioner = await getCaptioner(requestId);
      postProgress(requestId, 'inferring', 'Generating image caption locally on your device…', 95);
      const output = await captioner(payload.imageUrl, {
        max_new_tokens: 36,
        num_beams: 3,
        repetition_penalty: 1.35,
        no_repeat_ngram_size: 2,
      });
      const text = Array.isArray(output) ? output[0]?.generated_text : output?.generated_text;
      self.postMessage({
        type: 'result',
        requestId,
        result: { caption: (text || '').trim() },
      });
    } else if (type === 'transcribe-audio') {
      const transcriber = await getWhisper(requestId);
      postProgress(requestId, 'inferring', 'Transcribing audio into timestamped captions…', 92);

      const languageMap: Record<string, string> = {
        en: 'english',
        hi: 'hindi',
        mr: 'marathi',
      };
      const language = languageMap[payload.language] || 'english';

      const output = await transcriber(payload.audio, {
        chunk_length_s: 25,
        stride_length_s: 5,
        language,
        task: 'transcribe',
        return_timestamps: true,
      });

      self.postMessage({
        type: 'result',
        requestId,
        result: {
          text: output?.text || '',
          chunks: Array.isArray(output?.chunks) ? output.chunks : [],
        },
      });
    } else if (type === 'embed-texts') {
      const embedder = await getEmbedder(requestId);
      const texts: string[] = Array.isArray(payload.texts) ? payload.texts : [];
      const vectors: number[][] = [];
      for (let i = 0; i < texts.length; i++) {
        const pct = Math.round(((i + 1) / Math.max(1, texts.length)) * 90) + 5;
        postProgress(requestId, 'inferring', `Computing local embedding ${i + 1} / ${texts.length}…`, pct);
        // multilingual-e5-small uses mean pooling + L2 normalization
        const out = await embedder(texts[i], { pooling: 'mean', normalize: true });
        vectors.push(Array.from(out.data as Float32Array));
      }
      self.postMessage({
        type: 'result',
        requestId,
        result: { vectors },
      });
    } else if (type === 'detect-objects') {
      const detector = await getDetector(requestId);
      postProgress(requestId, 'inferring', 'Detecting visible objects locally…', 95);
      const threshold = typeof payload.threshold === 'number' ? payload.threshold : 0.45;
      const output = await detector(payload.imageUrl, { threshold, percentage: true });
      const detections = Array.isArray(output)
        ? output.map((item: any) => ({
            label: String(item.label || 'object'),
            score: Number(item.score || 0),
            box: {
              xmin: Number(item.box?.xmin || 0),
              ymin: Number(item.box?.ymin || 0),
              xmax: Number(item.box?.xmax || 0),
              ymax: Number(item.box?.ymax || 0),
            },
          }))
        : [];
      self.postMessage({
        type: 'result',
        requestId,
        result: { detections },
      });
    }
  } catch (err: any) {
    self.postMessage({
      type: 'error',
      requestId,
      error: err?.message || String(err),
    });
  }
});
