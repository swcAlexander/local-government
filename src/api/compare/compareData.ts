export type SpreadsheetData = {
  rows: unknown[][];
  columnCount: number;
};

function numericKey(value: unknown, fileNumber: number, rowNumber: number): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  if (typeof value === 'number' && Number.isInteger(value) && !Number.isSafeInteger(value)) {
    throw new Error(`Числовий код у файлі ${fileNumber}, рядок ${rowNumber} таблиці, перевищує безпечну точність. Збережіть його в Excel як текст.`);
  }
  const match = String(value).trim().match(/^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i);
  if (!match) return null;
  const fraction = match[3] ?? match[4] ?? '';
  const digits = `${match[2] ?? ''}${fraction}`.replace(/^0+/, '');
  if (!digits) return null;
  const trailingZeros = digits.match(/0+$/)?.[0].length ?? 0;
  const significant = trailingZeros ? digits.slice(0, -trailingZeros) : digits;
  const exponent = BigInt(match[5] || '0') - BigInt(fraction.length) + BigInt(trailingZeros);
  return `${match[1] === '-' ? '-' : ''}${significant}e${exponent}`;
}

export const compareData = (
  data1: SpreadsheetData,
  data2: SpreadsheetData,
  col1Index: number,
  col2Index: number,
): { rows: unknown[][]; skippedFirst: number; skippedSecond: number } => {
  if ([col1Index, col2Index].some((index) => !Number.isSafeInteger(index) || index < 0)) {
    throw new Error('Номери колонок повинні бути додатними цілими числами.');
  }
  if (data1.rows.length === 0 || data2.rows.length === 0) {
    throw new Error('Один із вибраних аркушів порожній.');
  }
  if (col1Index >= data1.columnCount) {
    throw new Error('Колонка з кодом відсутня на аркуші першого файлу. Перевірте її номер.');
  }
  if (col2Index >= data2.columnCount) {
    throw new Error('Колонка з кодом відсутня на аркуші другого файлу. Перевірте її номер.');
  }
  const matches = new Map<string, number>();
  let skippedSecond = 0;
  data2.rows.slice(1).forEach((row, index) => {
    const key = numericKey(row[col2Index], 2, index + 2);
    if (key === null) {
      skippedSecond++;
      return;
    }
    matches.set(key, (matches.get(key) ?? 0) + 1);
  });

  const result = [data1.rows[0].slice()];
  let skippedFirst = 0;
  data1.rows.slice(1).forEach((row, index) => {
    const key = numericKey(row[col1Index], 1, index + 2);
    if (key === null) {
      skippedFirst++;
      return;
    }
    const count = matches.get(key) ?? 0;
    for (let index = 0; index < count; index++) {
      result.push(row.slice());
    }
  });
  return { rows: result, skippedFirst, skippedSecond };
};
