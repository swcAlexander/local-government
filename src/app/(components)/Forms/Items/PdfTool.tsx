'use client';

import { useEffect, useRef, useState } from 'react';
import { processPdfTool, type CompressionMode, type PdfOperation } from '@/api/pdf/pdfTools';
import styles from './pdfTool.module.scss';

const settings: Record<PdfOperation, { title: string; action: string; accept: string; multiple: boolean }> = {
  merge: { title: "Об'єднання PDF", action: "Об'єднати PDF", accept: 'application/pdf,.pdf', multiple: true },
  split: { title: "Роз'єднання PDF", action: "Роз'єднати PDF", accept: 'application/pdf,.pdf', multiple: false },
  compress: { title: 'Зменшення PDF', action: 'Зменшити розмір', accept: 'application/pdf,.pdf', multiple: false },
  pdfToJpeg: { title: 'Конвертація PDF в JPEG', action: 'Конвертувати в JPEG', accept: 'application/pdf,.pdf', multiple: false },
  jpegToPdf: { title: 'Конвертація JPEG в PDF', action: 'Конвертувати в PDF', accept: 'image/jpeg,.jpg,.jpeg', multiple: true },
};

export default function PdfTool({ operation }: { operation: PdfOperation }) {
  const [files, setFiles] = useState<File[]>([]);
  const [ranges, setRanges] = useState('');
  const [compression, setCompression] = useState<CompressionMode>('lossless');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [download, setDownload] = useState<{ url: string; name: string } | null>(null);
  const mounted = useRef(false);
  const config = settings[operation];

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    return () => {
      if (download) URL.revokeObjectURL(download.url);
    };
  }, [download]);

  function moveFile(index: number, direction: -1 | 1) {
    setFiles((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setMessage('');
    setDownload(null);
    setBusy(true);
    try {
      const result = await processPdfTool(operation, files, ranges, compression);
      if (!mounted.current) return;
      const url = URL.createObjectURL(result.blob);
      setDownload({ url, name: result.name });
      const link = document.createElement('a');
      link.href = url;
      link.download = result.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setMessage(result.message);
    } catch (reason) {
      console.error('PDF operation failed:', reason);
      if (mounted.current) {
        setError(reason instanceof Error ? reason.message : 'Не вдалося обробити файл. Спробуйте ще раз.');
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <h2>{config.title}</h2>
      <p>Файли обробляються у вашому браузері та не надсилаються на сервер.</p>
      <fieldset disabled={busy}>
        <label htmlFor="pdf-tool-files">
          {config.multiple ? 'Оберіть файли' : 'Оберіть файл'}
        </label>
        <input
          id="pdf-tool-files"
          type="file"
          accept={config.accept}
          multiple={config.multiple}
          onChange={(event) => {
            setFiles(Array.from(event.target.files || []));
            setError('');
            setMessage('');
            setDownload(null);
          }}
        />
        {config.multiple && (
          <p>Виберіть усі файли одночасно. Їх можна впорядкувати нижче.</p>
        )}
        {config.multiple && files.length > 0 && (
          <ol className={styles.fileList} aria-label="Порядок файлів">
            {files.map((file, index) => (
              <li key={`${file.name}-${file.size}-${file.lastModified}-${index}`}>
                <span>{index + 1}. {file.name}</span>
                <div className={styles.orderButtons}>
                  <button type="button" onClick={() => moveFile(index, -1)} disabled={index === 0} aria-label={`Перемістити ${file.name} вище`}>↑</button>
                  <button type="button" onClick={() => moveFile(index, 1)} disabled={index === files.length - 1} aria-label={`Перемістити ${file.name} нижче`}>↓</button>
                </div>
              </li>
            ))}
          </ol>
        )}
        {operation === 'split' && (
          <>
            <label htmlFor="pdf-page-ranges">Діапазони сторінок</label>
            <input id="pdf-page-ranges" type="text" value={ranges} onChange={(event) => setRanges(event.target.value)} placeholder="Наприклад: 1-3, 5, 6-8" />
            <p>Кожен діапазон або окрема сторінка стане окремим PDF. Кілька файлів завантажаться ZIP-архівом.</p>
          </>
        )}
        {(operation === 'merge' || operation === 'split') && (
          <p>Збережіть оригінали: інтерактивні форми, закладки та підписи можуть не зберегтися.</p>
        )}
        {operation === 'compress' && (
          <>
            <label htmlFor="pdf-compression-mode">Спосіб зменшення</label>
            <select id="pdf-compression-mode" value={compression} onChange={(event) => setCompression(event.target.value === 'raster' ? 'raster' : 'lossless')}>
              <option value="lossless">Без втрати якості</option>
              <option value="raster">З растризацією сторінок</option>
            </select>
            {compression === 'lossless' ? (
              <p>Повторне пакування без зміни вмісту може не зменшити вже оптимізований PDF.</p>
            ) : (
              <p className={styles.warning}>Сторінки стануть зображеннями: якість може знизитися, а текст, посилання та форми більше не будуть доступні для виділення або редагування.</p>
            )}
          </>
        )}
        {operation === 'pdfToJpeg' && <p>Кожна сторінка стане зображенням JPEG. Кілька зображень завантажаться ZIP-архівом.</p>}
        <button className={styles.submit} type="submit">{busy ? 'Обробка…' : config.action}</button>
      </fieldset>
      {busy && <p role="status">Обробка файлів може зайняти деякий час. Не закривайте сторінку.</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {download && (
        <p>Якщо завантаження не почалося, <a href={download.url} download={download.name}>завантажте результат вручну</a>.</p>
      )}
    </form>
  );
}
