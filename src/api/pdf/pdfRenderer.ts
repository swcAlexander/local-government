export async function renderPdfPages(
  file: File,
  scale: number,
  quality: number,
  onPage: (jpeg: Uint8Array, width: number, height: number, index: number) => Promise<void>,
): Promise<void> {
  const pdfjs = await import('pdfjs-dist');
  const data = new Uint8Array(await file.arrayBuffer());
  const worker = new Worker(new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url), { type: 'module' });
  const pdfWorker: InstanceType<typeof pdfjs.PDFWorker> = pdfjs.PDFWorker.fromPort({ port: worker });
  const task = pdfjs.getDocument({ data, worker: pdfWorker });
  try {
    const pdf = await task.promise;
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index);
      const viewport = page.getViewport({ scale });
      const width = Math.ceil(viewport.width);
      const height = Math.ceil(viewport.height);
      if (width > 16384 || height > 16384 || width * height > 40000000) {
        throw new Error(`Сторінка ${index} занадто велика для обробки у браузері.`);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      try {
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Браузер не підтримує обробку зображень.');
        await page.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((result) => {
            if (result) resolve(result);
            else reject(new Error(`Не вдалося створити зображення сторінки ${index}.`));
          }, 'image/jpeg', quality);
        });
        const pageSize = page.getViewport({ scale: 1 });
        await onPage(new Uint8Array(await blob.arrayBuffer()), pageSize.width, pageSize.height, index);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
      }
    }
  } catch (error) {
    if (error instanceof Error && (error.name === 'PasswordException' || error.name === 'InvalidPDFException')) {
      console.error('PDF rendering failed:', error);
      throw new Error('Не вдалося відкрити PDF. Перевірте, чи файл коректний і не захищений паролем.');
    }
    throw error;
  } finally {
    try {
      await task.destroy();
    } finally {
      pdfWorker.destroy();
      worker.terminate();
    }
  }
}
