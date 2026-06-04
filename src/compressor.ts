import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
// @ts-ignore
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?raw';

interface ProgressEvent {
  phase: string;
  progress: number;
  message?: string;
}

interface CompressOptions {
  preset: 'lossless' | 'balanced' | 'max' | 'custom';
  customRatio?: number; // 10 to 90
  onProgress?: (event: ProgressEvent) => void;
}

export async function compressPdf(
  fileBuffer: ArrayBuffer,
  options: CompressOptions
) {
  const startTime = Date.now();
  const originalSize = fileBuffer.byteLength;
  const { preset, customRatio = 50, onProgress } = options;

  const triggerProgress = (phase: string, progress: number, message?: string) => {
    if (onProgress) {
      onProgress({ phase, progress, message });
    }
  };

  triggerProgress("init", 5, "Đang đọc cấu trúc file PDF...");

  // Load using pdf-lib
  const pdfDoc = await PDFDocument.load(fileBuffer, {
    ignoreEncryption: true,
    throwOnInvalidObject: false
  });

  const pageCount = pdfDoc.getPageCount();

  triggerProgress("optimize", 20, "Tối ưu hóa cấu trúc cơ bản...");

  // Lossless early return (no image downscaling)
  if (preset === 'lossless' || (preset === 'custom' && customRatio >= 85)) {
    const savedBytes = await pdfDoc.save({
      useObjectStreams: true,
      addDefaultPage: false
    });
    
    const finalSize = savedBytes.length;
    const bytesSaved = originalSize - finalSize;
    const percentageSaved = bytesSaved > 0 ? (bytesSaved / originalSize) * 100 : 0;

    triggerProgress("complete", 100, "Nén không tổn hao hoàn tất!");

    return {
      pdf: savedBytes,
      stats: {
        originalSize,
        compressedSize: finalSize,
        percentageSaved,
        presetUsed: preset,
        processingTime: Date.now() - startTime
      }
    };
  }

  // Calculate quality & DPI dynamically based on presets or custom ratio
  let targetDPI = 140;
  let jpegQuality = 0.65;

  if (preset === 'balanced') {
    targetDPI = 140;
    jpegQuality = 0.65;
  } else if (preset === 'max') {
    targetDPI = 85;
    jpegQuality = 0.45;
  } else if (preset === 'custom') {
    // customRatio is 10 to 84 (since >= 85 goes to lossless)
    // Scale DPI linearly from 72 (at 10%) to 180 (at 84%)
    targetDPI = Math.round(72 + ((customRatio - 10) / (84 - 10)) * (180 - 72));
    // Scale Quality linearly from 0.35 (at 10%) to 0.85 (at 84%)
    jpegQuality = 0.35 + ((customRatio - 10) / (84 - 10)) * (0.85 - 0.35);
  }

  console.log(`[Compressor] Custom Settings: targetDPI=${targetDPI}, jpegQuality=${jpegQuality.toFixed(2)}`);
  triggerProgress("images", 40, "Khởi tạo tiến trình nén hình ảnh...");

  // Setup pdf.js worker path using Blob URL for self-containment
  const workerBlob = new Blob([pdfjsWorker], { type: 'application/javascript' });
  const workerUrl = URL.createObjectURL(workerBlob);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

  // Load document in pdfjs
  const pdfjsDoc = await pdfjsLib.getDocument({ data: fileBuffer }).promise;
  
  // Create a new PDF document using pdf-lib
  const newPdfDoc = await PDFDocument.create();

  // Loop through pages and render them onto Canvas, then compress as JPEG
  for (let i = 1; i <= pageCount; i++) {
    const progressPercent = Math.round(40 + (i / pageCount) * 50);
    triggerProgress("images", progressPercent, `Đang nén trang ${i}/${pageCount}...`);

    const page = await pdfjsDoc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });

    // Calculate scale factor from target DPI
    // Standard viewport is at 72 DPI (since 1 inch = 72 points)
    let scale = targetDPI / 72;
    
    // Safety cap: don't let viewport dimension exceed 3000px to avoid browser memory crash
    let width = Math.floor(viewport.width * scale);
    let height = Math.floor(viewport.height * scale);
    const maxDimension = 3000;
    if (width > maxDimension || height > maxDimension) {
      const scaleDown = maxDimension / Math.max(width, height);
      scale *= scaleDown;
      width = Math.floor(viewport.width * scale);
      height = Math.floor(viewport.height * scale);
    }

    const scaledViewport = page.getViewport({ scale });

    // Setup Canvas
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: false });
    if (!ctx) {
      throw new Error("Không thể khởi tạo Canvas 2D context");
    }

    canvas.width = width;
    canvas.height = height;

    // Render page to canvas
    await page.render({
      canvasContext: ctx,
      viewport: scaledViewport
    }).promise;

    // Export to compressed JPEG
    const jpegDataUrl = canvas.toDataURL("image/jpeg", jpegQuality);
    const base64Data = jpegDataUrl.split(",")[1];
    
    // Convert base64 to Uint8Array
    const binaryString = atob(base64Data);
    const bytes = new Uint8Array(binaryString.length);
    for (let j = 0; j < binaryString.length; j++) {
      bytes[j] = binaryString.charCodeAt(j);
    }

    // Embed JPEG in new PDF document
    const embeddedImage = await newPdfDoc.embedJpg(bytes);
    
    // Create new page and draw image occupying the entire page
    const newPage = newPdfDoc.addPage([viewport.width, viewport.height]);
    newPage.drawImage(embeddedImage, {
      x: 0,
      y: 0,
      width: viewport.width,
      height: viewport.height
    });

    // Clean up canvas references to prevent memory leaks
    canvas.width = 0;
    canvas.height = 0;
    ctx.clearRect(0, 0, 1, 1);

    // Yield control back to main thread periodically so UI doesn't freeze
    await new Promise((resolve) => setTimeout(resolve, 30));
  }

  triggerProgress("finalize", 95, "Đang đóng gói và lưu tệp PDF...");

  // Save new PDF
  const finalPdfBytes = await newPdfDoc.save({
    useObjectStreams: true,
    addDefaultPage: false
  });

  const finalSize = finalPdfBytes.length;

  // Failsafe: if the compressed PDF is larger than original, return original
  let finalPdf = finalPdfBytes;
  let finalCompressedSize = finalSize;

  if (finalSize > originalSize) {
    finalPdf = new Uint8Array(fileBuffer);
    finalCompressedSize = originalSize;
  }

  const bytesSaved = originalSize - finalCompressedSize;
  const percentageSaved = bytesSaved > 0 ? (bytesSaved / originalSize) * 100 : 0;

  triggerProgress("complete", 100, "Hoàn tất nén PDF!");

  return {
    pdf: finalPdf,
    stats: {
      originalSize,
      compressedSize: finalCompressedSize,
      percentageSaved,
      presetUsed: preset,
      processingTime: Date.now() - startTime
    }
  };
}
