/// <reference types="vite/client" />
import { jsPDF } from 'jspdf';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export const MAX_STORAGE_ATTACHMENT_BYTES = 100 * 1024; // 100 KB hard ceiling
export const TARGET_STORAGE_ATTACHMENT_BYTES = 95 * 1024; // 95 KB target so saved output is safely <= 100 KB

let pdfWorkerConfigured = false;
function ensurePdfWorkerConfigured() {
  if (!pdfWorkerConfigured && typeof window !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    pdfWorkerConfigured = true;
  }
}

export interface CompressionResult {
  dataUrl: string;
  mimeType: string;
  originalBytes: number;
  compressedBytes: number;
  wasCompressed: boolean;
}

/**
 * Computes the decoded binary byte size of a Data URL (e.g. data:image/jpeg;base64,... or data:application/pdf;base64,...).
 */
export function getDataUrlByteSize(dataUrl?: string | null): number {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return 0;
  }
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const header = dataUrl.slice(0, commaIdx).toLowerCase();
  const body = dataUrl.slice(commaIdx + 1);
  if (header.includes(';base64')) {
    const clean = body.replace(/\s/g, '');
    const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
  }
  try {
    return new Blob([decodeURIComponent(body)]).size;
  } catch {
    return body.length;
  }
}

/**
 * Formats a byte count cleanly as KB or MB for compact UI badges.
 */
export function formatFileSizeKB(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64.replace(/\s/g, ''));
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function extractMimeFromDataUrl(dataUrl: string, fallback = 'application/octet-stream'): string {
  const match = dataUrl.match(/^data:([^;,]+)/i);
  const detected = match?.[1]?.trim().toLowerCase();
  if (!detected) return fallback;
  return detected === 'image/jpg' ? 'image/jpeg' : detected;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image for compression.'));
    img.src = src;
  });
}

function drawImageOnWhiteCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(targetWidth));
  canvas.height = Math.max(1, Math.round(targetHeight));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

/**
 * Optimizes an oversized image for AI OCR readability (<= 700 KB, max 1600px) without degrading detail.
 */
export async function optimizeImageForOcr(
  dataUrl: string,
  mimeType: string = 'image/jpeg'
): Promise<{ dataUrl: string; mimeType: string }> {
  if (typeof document === 'undefined' || !mimeType.startsWith('image/') || mimeType === 'image/svg+xml') {
    return { dataUrl, mimeType };
  }
  const origBytes = getDataUrlByteSize(dataUrl);
  if (origBytes <= 700 * 1024) {
    return { dataUrl, mimeType };
  }
  try {
    const img = await loadImageElement(dataUrl);
    const MAX_DIM = 1600;
    let w = img.width;
    let h = img.height;
    if (w > MAX_DIM || h > MAX_DIM) {
      const ratio = Math.min(MAX_DIM / w, MAX_DIM / h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }
    const canvas = drawImageOnWhiteCanvas(img, w, h);
    const optimized = canvas.toDataURL('image/jpeg', 0.86);
    if (getDataUrlByteSize(optimized) < origBytes) {
      return { dataUrl: optimized, mimeType: 'image/jpeg' };
    }
    return { dataUrl, mimeType };
  } catch {
    return { dataUrl, mimeType };
  }
}

/**
 * Compresses any raster image Data URL (JPG/PNG/WebP) to <= 100 KB (target 95 KB) before saving.
 * Images already <= 100 KB are preserved without re-encoding.
 */
export async function compressImageDataUrlToMaxBytes(
  dataUrl: string,
  mimeType?: string,
  targetBytes: number = TARGET_STORAGE_ATTACHMENT_BYTES
): Promise<CompressionResult> {
  const detectedMime = mimeType || extractMimeFromDataUrl(dataUrl, 'image/jpeg');
  const originalBytes = getDataUrlByteSize(dataUrl);

  if (
    typeof document === 'undefined' ||
    !detectedMime.startsWith('image/') ||
    detectedMime === 'image/svg+xml'
  ) {
    return {
      dataUrl,
      mimeType: detectedMime,
      originalBytes,
      compressedBytes: originalBytes,
      wasCompressed: false,
    };
  }

  if (originalBytes > 0 && originalBytes <= MAX_STORAGE_ATTACHMENT_BYTES) {
    return {
      dataUrl,
      mimeType: detectedMime,
      originalBytes,
      compressedBytes: originalBytes,
      wasCompressed: false,
    };
  }

  try {
    const img = await loadImageElement(dataUrl);
    const naturalW = img.naturalWidth || img.width || 1200;
    const naturalH = img.naturalHeight || img.height || 900;
    const maxSourceDim = Math.max(naturalW, naturalH);

    // Dimension ladder & quality ladder tuned for passports, IDs, tickets, and portraits
    const dimSteps = [1350, 1100, 900, 720, 560, 420, 320].filter(
      (d, idx) => d < maxSourceDim || idx === 0
    );
    const qualitySteps = [0.80, 0.66, 0.52, 0.40, 0.30, 0.22, 0.15];

    let bestDataUrl = dataUrl;
    let bestBytes = originalBytes;

    for (const maxDim of dimSteps) {
      const ratio = maxSourceDim > maxDim ? maxDim / maxSourceDim : 1;
      const w = Math.max(1, Math.round(naturalW * ratio));
      const h = Math.max(1, Math.round(naturalH * ratio));
      const canvas = drawImageOnWhiteCanvas(img, w, h);

      for (const quality of qualitySteps) {
        const candidate = canvas.toDataURL('image/jpeg', quality);
        const candidateBytes = getDataUrlByteSize(candidate);

        if (candidateBytes < bestBytes || bestDataUrl === dataUrl) {
          bestDataUrl = candidate;
          bestBytes = candidateBytes;
        }

        if (candidateBytes <= targetBytes) {
          return {
            dataUrl: candidate,
            mimeType: 'image/jpeg',
            originalBytes,
            compressedBytes: candidateBytes,
            wasCompressed: true,
          };
        }
      }
    }

    return {
      dataUrl: bestDataUrl,
      mimeType: bestDataUrl === dataUrl ? detectedMime : 'image/jpeg',
      originalBytes,
      compressedBytes: bestBytes,
      wasCompressed: bestDataUrl !== dataUrl,
    };
  } catch {
    return {
      dataUrl,
      mimeType: detectedMime,
      originalBytes,
      compressedBytes: originalBytes,
      wasCompressed: false,
    };
  }
}

/**
 * Compresses any PDF Data URL to <= 100 KB (target 95 KB) by rendering pages via pdfjs-dist
 * and repackaging as a compact JPEG-encoded PDF using jsPDF.
 * PDFs already <= 100 KB are preserved untouched.
 */
export async function compressPdfDataUrlToMaxBytes(
  dataUrl: string,
  targetBytes: number = TARGET_STORAGE_ATTACHMENT_BYTES
): Promise<CompressionResult> {
  const originalBytes = getDataUrlByteSize(dataUrl);

  if (typeof document === 'undefined') {
    return {
      dataUrl,
      mimeType: 'application/pdf',
      originalBytes,
      compressedBytes: originalBytes,
      wasCompressed: false,
    };
  }

  if (originalBytes > 0 && originalBytes <= MAX_STORAGE_ATTACHMENT_BYTES) {
    return {
      dataUrl,
      mimeType: 'application/pdf',
      originalBytes,
      compressedBytes: originalBytes,
      wasCompressed: false,
    };
  }

  ensurePdfWorkerConfigured();

  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
  let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  try {
    const rawBytes = dataUrlToUint8Array(dataUrl);
    loadingTask = pdfjsLib.getDocument({ data: rawBytes });
    pdfDoc = await loadingTask.promise;

    const totalPages = pdfDoc.numPages;
    // Cap rendered pages for extreme documents so compression completes reliably under 100 KB
    const maxPagesToPack = Math.min(totalPages, 12);
    const baseScale = totalPages <= 2 ? 1.45 : totalPages <= 5 ? 1.1 : 0.85;

    const renderedPages: Array<{
      canvas: HTMLCanvasElement;
      ptWidth: number;
      ptHeight: number;
    }> = [];

    for (let pageNum = 1; pageNum <= maxPagesToPack; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1.0 });
      const renderViewport = page.getViewport({ scale: baseScale });

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = Math.max(1, Math.round(renderViewport.width));
      pageCanvas.height = Math.max(1, Math.round(renderViewport.height));

      const ctx = pageCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        await page.render({
          canvas: pageCanvas,
          canvasContext: ctx,
          viewport: renderViewport,
        }).promise;
      }

      renderedPages.push({
        canvas: pageCanvas,
        ptWidth: baseViewport.width,
        ptHeight: baseViewport.height,
      });
    }

    if (renderedPages.length === 0) {
      return {
        dataUrl,
        mimeType: 'application/pdf',
        originalBytes,
        compressedBytes: originalBytes,
        wasCompressed: false,
      };
    }

    // Progressive scale & JPEG quality ladder until packed PDF <= targetBytes
    const passes: Array<{ scaleFactor: number; quality: number }> =
      renderedPages.length <= 2
        ? [
            { scaleFactor: 1.0, quality: 0.68 },
            { scaleFactor: 0.85, quality: 0.54 },
            { scaleFactor: 0.72, quality: 0.42 },
            { scaleFactor: 0.58, quality: 0.32 },
            { scaleFactor: 0.46, quality: 0.24 },
            { scaleFactor: 0.36, quality: 0.17 },
          ]
        : [
            { scaleFactor: 0.82, quality: 0.45 },
            { scaleFactor: 0.68, quality: 0.34 },
            { scaleFactor: 0.54, quality: 0.25 },
            { scaleFactor: 0.42, quality: 0.18 },
            { scaleFactor: 0.32, quality: 0.13 },
            { scaleFactor: 0.24, quality: 0.10 },
          ];

    let bestDataUrl = dataUrl;
    let bestBytes = originalBytes;

    for (const pass of passes) {
      const first = renderedPages[0];
      const doc = new jsPDF({
        orientation: first.ptWidth > first.ptHeight ? 'l' : 'p',
        unit: 'pt',
        format: [first.ptWidth, first.ptHeight],
        compress: true,
      });

      for (let idx = 0; idx < renderedPages.length; idx++) {
        const p = renderedPages[idx];
        if (idx > 0) {
          doc.addPage([p.ptWidth, p.ptHeight], p.ptWidth > p.ptHeight ? 'l' : 'p');
        }

        const scaledCanvas =
          pass.scaleFactor >= 0.99
            ? p.canvas
            : drawImageOnWhiteCanvas(
                p.canvas,
                p.canvas.width * pass.scaleFactor,
                p.canvas.height * pass.scaleFactor
              );

        const imgData = scaledCanvas.toDataURL('image/jpeg', pass.quality);
        doc.addImage(imgData, 'JPEG', 0, 0, p.ptWidth, p.ptHeight, undefined, 'FAST');
      }

      const arrayBuffer = doc.output('arraybuffer');
      const candidateBytes = arrayBuffer.byteLength;

      if (candidateBytes < bestBytes) {
        const base64 = arrayBufferToBase64(arrayBuffer);
        bestDataUrl = `data:application/pdf;base64,${base64}`;
        bestBytes = candidateBytes;
      }

      if (candidateBytes <= targetBytes) {
        return {
          dataUrl: bestDataUrl,
          mimeType: 'application/pdf',
          originalBytes,
          compressedBytes: bestBytes,
          wasCompressed: true,
        };
      }
    }

    return {
      dataUrl: bestDataUrl,
      mimeType: 'application/pdf',
      originalBytes,
      compressedBytes: bestBytes,
      wasCompressed: bestDataUrl !== dataUrl,
    };
  } catch (err) {
    console.warn('PDF compression fallback to original:', err);
    return {
      dataUrl,
      mimeType: 'application/pdf',
      originalBytes,
      compressedBytes: originalBytes,
      wasCompressed: false,
    };
  } finally {
    if (pdfDoc) {
      try {
        await pdfDoc.cleanup();
      } catch {
        // Ignore cleanup errors
      }
    }
    if (loadingTask) {
      try {
        await loadingTask.destroy();
      } catch {
        // Ignore destroy errors
      }
    }
  }
}

/**
 * Automatically compresses any PDF or Image Data URL to <= 100 KB (target 95 KB).
 * External http(s) links and already-small files (<= 100 KB) are returned unchanged.
 */
export async function compressAttachmentDataUrl(
  dataUrl: string,
  targetBytes: number = TARGET_STORAGE_ATTACHMENT_BYTES
): Promise<CompressionResult> {
  if (!dataUrl || !dataUrl.startsWith('data:')) {
    return {
      dataUrl,
      mimeType: 'application/octet-stream',
      originalBytes: 0,
      compressedBytes: 0,
      wasCompressed: false,
    };
  }

  const mimeType = extractMimeFromDataUrl(dataUrl);
  if (mimeType === 'application/pdf') {
    return compressPdfDataUrlToMaxBytes(dataUrl, targetBytes);
  }
  if (mimeType.startsWith('image/')) {
    return compressImageDataUrlToMaxBytes(dataUrl, mimeType, targetBytes);
  }

  const bytes = getDataUrlByteSize(dataUrl);
  return {
    dataUrl,
    mimeType,
    originalBytes: bytes,
    compressedBytes: bytes,
    wasCompressed: false,
  };
}
