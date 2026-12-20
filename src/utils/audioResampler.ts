/**
 * Decode an uploaded audio or video File directly in the browser using Web Audio API
 * and resample it to a 16 kHz mono Float32Array suitable for Whisper models.
 */
export async function decodeMediaTo16kMono(file: File, maxSeconds = 180): Promise<{
  audio: Float32Array;
  duration: number;
  truncated: boolean;
}> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is not supported in this browser.');
  }

  const audioCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    void audioCtx.close().catch(() => {});
  }

  const targetRate = 16000;
  const fullDuration = decoded.duration;
  const usableDuration = Math.min(fullDuration, maxSeconds);
  const truncated = fullDuration > maxSeconds;
  const targetLength = Math.max(1, Math.floor(usableDuration * targetRate));

  const offlineCtx = new OfflineAudioContext(1, targetLength, targetRate);
  const source = offlineCtx.createBufferSource();
  source.buffer = decoded;
  source.connect(offlineCtx.destination);
  source.start(0);

  const rendered = await offlineCtx.startRendering();
  const channelData = rendered.getChannelData(0);

  // Return a clean copy so it can be transferred safely to a Web Worker
  return {
    audio: new Float32Array(channelData),
    duration: usableDuration,
    truncated,
  };
}
