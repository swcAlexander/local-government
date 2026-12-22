'use client';

import { useEffect, useRef, useState } from 'react';
import { compareData } from '@/api/compare/compareData';
import { readXlsxFile } from '@/api/compare/readXLSX';
import { createXlsxFile } from '@/api/compare/createXLSX';
import styles from './comparison.module.scss';

function positiveIndex(value: string, label: string): number {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) {
    throw new Error(`${label}: введіть додатне ціле число.`);
  }
  return Number(value) - 1;
}

const Compare: React.FC = () => {
  const file1Ref = useRef<HTMLInputElement>(null);
  const file2Ref = useRef<HTMLInputElement>(null);
  const sheet1Ref = useRef<HTMLInputElement>(null);
  const sheet2Ref = useRef<HTMLInputElement>(null);
  const column1Ref = useRef<HTMLInputElement>(null);
  const column2Ref = useRef<HTMLInputElement>(null);
  const phoneColumnRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [download, setDownload] = useState<{ url: string; name: string } | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    return () => {
      if (download) URL.revokeObjectURL(download.url);
    };
  }, [download]);

  async function compareForm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setMessage('');
    setDownload(null);
    setBusy(true);
    try {
      const file1 = file1Ref.current?.files?.[0];
      const file2 = file2Ref.current?.files?.[0];
      if (!file1 || !file2) throw new Error('Оберіть обидва файли XLSX.');

      const sheet1 = positiveIndex(sheet1Ref.current?.value ?? '', 'Аркуш першого файлу');
      const sheet2 = positiveIndex(sheet2Ref.current?.value ?? '', 'Аркуш другого файлу');
      const column1 = positiveIndex(column1Ref.current?.value ?? '', 'Колонка коду першого файлу');
      const column2 = positiveIndex(column2Ref.current?.value ?? '', 'Колонка коду другого файлу');
      if (phoneColumnRef.current?.validity.badInput) {
        throw new Error('Колонка телефону: введіть додатне ціле число або залиште поле порожнім.');
      }
      const phoneValue = phoneColumnRef.current?.value.trim() ?? '';
      const phoneColumn = phoneValue ? positiveIndex(phoneValue, 'Колонка телефону') : column2 + 1;

      const [data1, data2] = await Promise.all([
        readXlsxFile(file1, sheet1),
        readXlsxFile(file2, sheet2),
      ]);
      const result = compareData(data1, data2, column1, column2, phoneColumn);
      const blob = createXlsxFile(result.rows);
      if (!mounted.current) return;

      const name = 'result.xlsx';
      const url = URL.createObjectURL(blob);
      setDownload({ url, name });
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setMessage(`Знайдено збігів: ${result.rows.length - 1}. Пропущено рядків із порожнім, нульовим або нечисловим кодом: файл 1 — ${result.skippedFirst}, файл 2 — ${result.skippedSecond}. Файл результату готовий.`);
    } catch (reason) {
      console.error('Excel comparison failed:', reason);
      if (mounted.current) {
        setError(reason instanceof Error ? reason.message : 'Не вдалося порівняти файли. Спробуйте ще раз.');
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  function clearResult() {
    setError('');
    setMessage('');
    setDownload(null);
  }

  return (
    <form onSubmit={compareForm} onChange={clearResult} className={styles.compareForm} noValidate>
      <h2>Порівняння Excel</h2>
      <p>Файли XLSX обробляються у браузері та не надсилаються на сервер.</p>
      <p>Перший рядок кожної таблиці — заголовок. Результат містить лише збіги й телефон із другого файлу. Коди порівнюються як числа; початкові нулі ігноруються.</p>
      <fieldset disabled={busy}>
        <section aria-labelledby="compare-first-heading">
          <h3 id="compare-first-heading">Перший файл</h3>
          <label htmlFor="compare-file1">Файл XLSX</label>
          <input type="file" accept=".xlsx" id="compare-file1" ref={file1Ref} />
          <label htmlFor="compare-sheet1">Номер аркуша</label>
          <input type="number" id="compare-sheet1" ref={sheet1Ref} min="1" step="1" defaultValue="1" />
          <label htmlFor="compare-column1">Номер колонки з кодом</label>
          <input type="number" id="compare-column1" ref={column1Ref} min="1" step="1" defaultValue="4" />
        </section>

        <section aria-labelledby="compare-second-heading">
          <h3 id="compare-second-heading">Другий файл</h3>
          <label htmlFor="compare-file2">Файл XLSX</label>
          <input type="file" accept=".xlsx" id="compare-file2" ref={file2Ref} />
          <label htmlFor="compare-sheet2">Номер аркуша</label>
          <input type="number" id="compare-sheet2" ref={sheet2Ref} min="1" step="1" defaultValue="1" />
          <label htmlFor="compare-column2">Номер колонки з кодом</label>
          <input type="number" id="compare-column2" ref={column2Ref} min="1" step="1" defaultValue="4" />
          <label htmlFor="compare-phone-column">Номер колонки з телефоном (необов’язково)</label>
          <input type="number" id="compare-phone-column" ref={phoneColumnRef} min="1" step="1" placeholder="Наступна після колонки з кодом" aria-describedby="compare-phone-hint" />
          <p id="compare-phone-hint">Укажіть номер колонки, щоб вибрати її замість наступної після коду. A = 1, B = 2 і так далі.</p>
        </section>

        <button type="submit">{busy ? 'Порівняння…' : 'Порівняти файли'}</button>
      </fieldset>
      {busy && <p role="status">Порівняння файлів може зайняти деякий час.</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {download && <p>Якщо завантаження не почалося, <a href={download.url} download={download.name}>завантажте результат вручну</a>.</p>}
    </form>
  );
};

export default Compare;
