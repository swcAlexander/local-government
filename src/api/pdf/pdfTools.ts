import { degrees, PDFDocument } from 'pdf-lib';
import { orientation as readOrientation } from 'exifr';
import JSZip from 'jszip';
import { renderPdfPages } from './pdfRenderer';

export type PdfOperation = 'merge' | 'split' | 'compress' | 'pdfToJpeg' | 'jpegToPdf';
export type CompressionMode = 'lossless' | 'raster';

type OutputFile = { name: string; data: Uint8Array };

function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_') || 'document';
}

export function parsePageRanges(value: string, pageCount: number): number[][] {
  const parts = value.split(',');
  if (!value.trim() || parts.some((part) => !part.trim())) {
    throw new Error('Вкажіть сторінки або діапазони через кому, наприклад: 1-3, 5, 6-8.');
  }

  return parts.map((part) => {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) {
      throw new Error('Некоректний діапазон. Приклад: 1-3, 5, 6-8.');
    }
    const start = Number(match[1]);
    const end = Number(match[2] || match[1]);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start || end > pageCount) {
      throw new Error(`Вкажіть сторінки від 1 до ${pageCount}; початок діапазону не може бути більшим за кінець.`);
    }
    return Array.from({ length: end - start + 1 }, (_, index) => start + index - 1);
  });
}

async function loadPdf(file: File): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  } catch (error) {
    console.error('PDF load failed:', error);
    throw new Error(`Не вдалося відкрити «${file.name}». Перевірте, чи файл є коректним PDF і не захищений паролем.`);
  }
}

async function mergePdfs(files: File[]): Promise<OutputFile[]> {
  if (files.length < 2) throw new Error('Оберіть щонайменше два PDF-файли.');
  const result = await PDFDocument.create();
  for (const file of files) {
    const source = await loadPdf(file);
    const pages = await result.copyPages(source, source.getPageIndices());
    pages.forEach((page) => result.addPage(page));
  }
  return [{ name: 'merged.pdf', data: await result.save() }];
}

async function splitPdf(file: File, ranges: string): Promise<OutputFile[]> {
  const source = await loadPdf(file);
  const groups = parsePageRanges(ranges, source.getPageCount());
  const output: OutputFile[] = [];
  for (let index = 0; index < groups.length; index++) {
    const result = await PDFDocument.create();
    const copiedPages = await result.copyPages(source, groups[index]);
    copiedPages.forEach((page) => result.addPage(page));
    output.push({ name: `${baseName(file.name)}-part-${index + 1}.pdf`, data: await result.save() });
  }
  return output;
}

function withoutExif(data: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let retained = 0;
  let offset = 2;
  while (offset < data.length) {
    const start = offset;
    if (data[offset] !== 0xff) throw new Error('Некоректна структура JPEG.');
    while (offset < data.length && data[offset] === 0xff) offset++;
    const marker = data[offset++];
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (offset + 2 > data.length) throw new Error('Некоректна структура JPEG.');
    const length = (data[offset] << 8) | data[offset + 1];
    const end = offset + length;
    if (length < 2 || end > data.length) throw new Error('Некоректна структура JPEG.');
    if (
      marker === 0xe1 && length >= 8 &&
      data[offset + 2] === 0x45 && data[offset + 3] === 0x78 &&
      data[offset + 4] === 0x69 && data[offset + 5] === 0x66 &&
      data[offset + 6] === 0 && data[offset + 7] === 0
    ) {
      parts.push(data.subarray(retained, start));
      retained = end;
    }
    offset = end;
  }
  parts.push(data.subarray(retained));
  const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let position = 0;
  parts.forEach((part) => {
    result.set(part, position);
    position += part.length;
  });
  return result;
}

async function jpegToPdf(files: File[]): Promise<OutputFile[]> {
  const result = await PDFDocument.create();
  for (const file of files) {
    let image;
    let orientation: number | undefined;
    try {
      const data = await file.arrayBuffer();
      orientation = await readOrientation(data);
      // Remove EXIF so PDF viewers do not apply the orientation a second time.
      image = await result.embedJpg(orientation === undefined ? data : withoutExif(new Uint8Array(data)));
    } catch (error) {
      console.error('JPEG load failed:', error);
      throw new Error(`Не вдалося відкрити «${file.name}». Оберіть коректне зображення JPEG.`);
    }
    const { width, height } = image;
    if (orientation !== undefined && (!Number.isInteger(orientation) || orientation < 1 || orientation > 8)) {
      throw new Error(`Некоректна EXIF-орієнтація у файлі «${file.name}».`);
    }
    const swapsDimensions = orientation !== undefined && orientation >= 5;
    const page = result.addPage(swapsDimensions ? [height, width] : [width, height]);
    const options = { x: 0, y: 0, width, height, rotate: degrees(0) };
    switch (orientation) {
      case 2:
        options.x = width;
        options.width = -width;
        break;
      case 3:
        options.x = width;
        options.y = height;
        options.rotate = degrees(180);
        break;
      case 4:
        options.y = height;
        options.height = -height;
        break;
      case 5:
        options.x = height;
        options.y = width;
        options.height = -height;
        options.rotate = degrees(-90);
        break;
      case 6:
        options.y = width;
        options.rotate = degrees(-90);
        break;
      case 7:
        options.height = -height;
        options.rotate = degrees(90);
        break;
      case 8:
        options.x = height;
        options.rotate = degrees(90);
        break;
    }
    page.drawImage(image, options);
  }
  return [{ name: 'images.pdf', data: await result.save() }];
}

async function pdfToJpeg(file: File): Promise<OutputFile[]> {
  const output: OutputFile[] = [];
  await renderPdfPages(file, 1.5, 0.9, async (jpeg, _width, _height, index) => {
    output.push({ name: `${baseName(file.name)}-page-${index}.jpg`, data: jpeg });
  });
  return output;
}

async function compressPdf(file: File, mode: CompressionMode): Promise<OutputFile[]> {
  let data: Uint8Array;
  if (mode === 'lossless') {
    const pdf = await loadPdf(file);
    data = await pdf.save({ useObjectStreams: true });
  } else {
    const result = await PDFDocument.create();
    await renderPdfPages(file, 1.25, 0.65, async (jpeg, width, height) => {
      const image = await result.embedJpg(jpeg);
      const page = result.addPage([width, height]);
      page.drawImage(image, { x: 0, y: 0, width, height });
    });
    data = await result.save();
  }
  if (data.byteLength >= file.size) {
    throw new Error('Цим способом не вдалося зменшити файл. Спробуйте інший режим або інший документ.');
  }
  return [{ name: `${baseName(file.name)}-compressed.pdf`, data }];
}

export async function processPdfTool(
  operation: PdfOperation,
  files: File[],
  ranges: string,
  compression: CompressionMode,
): Promise<{ blob: Blob; name: string; message: string }> {
  if (files.length === 0) throw new Error('Оберіть файл для обробки.');

  let output: OutputFile[];
  switch (operation) {
    case 'merge':
      output = await mergePdfs(files);
      break;
    case 'split':
      output = await splitPdf(files[0], ranges);
      break;
    case 'compress':
      output = await compressPdf(files[0], compression);
      break;
    case 'pdfToJpeg':
      output = await pdfToJpeg(files[0]);
      break;
    case 'jpegToPdf':
      output = await jpegToPdf(files);
      break;
  }

  if (output.length === 0) throw new Error('Документ не містить сторінок для обробки.');
  if (output.length === 1) {
    const type = output[0].name.endsWith('.jpg') ? 'image/jpeg' : 'application/pdf';
    const message = operation === 'compress'
      ? `Розмір зменшено з ${(files[0].size / 1024).toFixed(1)} до ${(output[0].data.byteLength / 1024).toFixed(1)} КБ.`
      : 'Файл готовий до завантаження.';
    return { blob: new Blob([Uint8Array.from(output[0].data).buffer], { type }), name: output[0].name, message };
  }
  const zip = new JSZip();
  output.forEach((item) => zip.file(item.name, item.data));
  return {
    blob: await zip.generateAsync({ type: 'blob' }),
    name: `${baseName(files[0].name)}-${operation === 'split' ? 'parts' : 'images'}.zip`,
    message: `Створено архів із ${output.length} файлами.`,
  };
}
