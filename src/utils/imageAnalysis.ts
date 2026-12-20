export interface ImageVisualReport {
  width: number;
  height: number;
  aspectRatio: string;
  orientation: 'landscape' | 'portrait' | 'square';
  brightness: 'very dark' | 'dark' | 'balanced' | 'bright' | 'very bright';
  brightnessScore: number; // 0-255
  contrast: 'low' | 'moderate' | 'high';
  contrastScore: number;
  dominantColors: { name: string; hex: string; percent: number }[];
  likelyDocumentOrText: boolean;
  edgeDensity: number; // 0-1
  summarySentence: string;
}

function closestColorName(r: number, g: number, b: number): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = (r * 0.299 + g * 0.587 + b * 0.114);
  const sat = max === 0 ? 0 : (max - min) / max;

  if (lum < 40) return 'black';
  if (lum > 225 && sat < 0.15) return 'white';
  if (sat < 0.16) {
    if (lum < 100) return 'dark gray';
    if (lum < 175) return 'gray';
    return 'light gray';
  }

  let hue = 0;
  if (max === r) hue = ((g - b) / (max - min)) * 60;
  else if (max === g) hue = (2 + (b - r) / (max - min)) * 60;
  else hue = (4 + (r - g) / (max - min)) * 60;
  if (hue < 0) hue += 360;

  if (hue < 18 || hue >= 345) return lum < 120 ? 'dark red' : 'red';
  if (hue < 42) return lum < 120 ? 'brown' : 'orange';
  if (hue < 70) return lum < 130 ? 'olive' : 'yellow';
  if (hue < 165) return lum < 110 ? 'dark green' : 'green';
  if (hue < 200) return 'teal';
  if (hue < 250) return lum < 100 ? 'navy blue' : 'blue';
  if (hue < 290) return 'purple';
  return 'pink';
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export async function analyzeImageCanvas(sourceUrl: string): Promise<ImageVisualReport> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image for visual analysis.'));
    el.src = sourceUrl;
  });

  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  const orientation: 'landscape' | 'portrait' | 'square' =
    Math.abs(width - height) / Math.max(width, height) < 0.08
      ? 'square'
      : width > height
        ? 'landscape'
        : 'portrait';

  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(width, height) || 1;
  const rw = Math.round(width / d);
  const rh = Math.round(height / d);
  const aspectRatio = rw > 20 || rh > 20 ? `${(width / height).toFixed(2)}:1` : `${rw}:${rh}`;

  const sampleW = 160;
  const sampleH = Math.max(40, Math.round((height / width) * sampleW));
  const canvas = document.createElement('canvas');
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable.');
  ctx.drawImage(img, 0, 0, sampleW, sampleH);

  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);
  const totalPixels = sampleW * sampleH;
  let sumLum = 0;
  const lums: number[] = new Array(totalPixels);
  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();

  for (let i = 0; i < totalPixels; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    sumLum += lum;
    lums[i] = lum;

    // quantize by color name bucket
    const name = closestColorName(r, g, b);
    const existing = buckets.get(name);
    if (existing) {
      existing.count += 1;
      existing.r += r;
      existing.g += g;
      existing.b += b;
    } else {
      buckets.set(name, { count: 1, r, g, b });
    }
  }

  const avgLum = sumLum / totalPixels;
  let variance = 0;
  for (let i = 0; i < totalPixels; i++) {
    variance += Math.pow(lums[i] - avgLum, 2);
  }
  const stdDev = Math.sqrt(variance / totalPixels);

  // Measure horizontal + vertical edge density (helpful heuristic for text/diagrams)
  let strongEdges = 0;
  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const idx = y * sampleW + x;
      const gx = Math.abs(lums[idx + 1] - lums[idx - 1]);
      const gy = Math.abs(lums[idx + sampleW] - lums[idx - sampleW]);
      if (gx + gy > 65) strongEdges++;
    }
  }
  const edgeDensity = strongEdges / totalPixels;

  const dominantColors = Array.from(buckets.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 4)
    .map(([name, val]) => ({
      name,
      hex: rgbToHex(val.r / val.count, val.g / val.count, val.b / val.count),
      percent: Math.round((val.count / totalPixels) * 100),
    }));

  const brightness: ImageVisualReport['brightness'] =
    avgLum < 55
      ? 'very dark'
      : avgLum < 105
        ? 'dark'
        : avgLum < 165
          ? 'balanced'
          : avgLum < 215
            ? 'bright'
            : 'very bright';

  const contrast: ImageVisualReport['contrast'] =
    stdDev < 38 ? 'low' : stdDev < 68 ? 'moderate' : 'high';

  const topColor = dominantColors[0]?.name || 'neutral';
  const isLightBg = topColor === 'white' || topColor === 'light gray';
  const likelyDocumentOrText = (isLightBg && edgeDensity > 0.08 && contrast !== 'low') || edgeDensity > 0.16;

  const colorList = dominantColors
    .slice(0, 3)
    .map((c) => `${c.name} (${c.percent}%)`)
    .join(', ');

  const summarySentence =
    `This is a ${orientation} image (${width}×${height} px, aspect ${aspectRatio}) with ${brightness} lighting and ${contrast} visual contrast. ` +
    `Dominant tones are ${colorList}.` +
    (likelyDocumentOrText
      ? ' High edge density suggests it may contain readable text, a slide, poster, or structured diagram.'
      : '');

  return {
    width,
    height,
    aspectRatio,
    orientation,
    brightness,
    brightnessScore: Math.round(avgLum),
    contrast,
    contrastScore: Math.round(stdDev),
    dominantColors,
    likelyDocumentOrText,
    edgeDensity: Number(edgeDensity.toFixed(3)),
    summarySentence,
  };
}

/**
 * Preprocess an image on canvas to improve Tesseract OCR accuracy on scans and photos.
 */
export async function preprocessImageForOcr(
  sourceUrl: string,
  options: { grayscale?: boolean; highContrast?: boolean; invert?: boolean; upscale?: boolean }
): Promise<string> {
  if (!options.grayscale && !options.highContrast && !options.invert && !options.upscale) {
    return sourceUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load image for preprocessing.'));
    el.src = sourceUrl;
  });

  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  // Upscale smaller phone screenshots for crisp Tesseract glyph recognition (capped at 2000px wide)
  const scale = natW < 950 ? Math.min(2, 1800 / Math.max(1, natW)) : 1;
  const w = Math.round(natW * scale);
  const h = Math.round(natH * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceUrl;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  if (!options.grayscale && !options.highContrast && !options.invert) {
    return canvas.toDataURL('image/png');
  }

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i];
    let g = d[i + 1];
    let b = d[i + 2];

    if (options.grayscale || options.highContrast) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      r = g = b = lum;
    }

    if (options.invert) {
      r = 255 - r;
      g = 255 - g;
      b = 255 - b;
    }

    if (options.highContrast) {
      // Gentle S-curve contrast boost that keeps thin font strokes intact (avoids obliterating UI text)
      const v = r < 128 ? Math.max(0, r * 0.72) : Math.min(255, 165 + (r - 128) * 0.72);
      r = g = b = v;
    }

    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}
