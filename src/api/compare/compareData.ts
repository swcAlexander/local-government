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
  data1: unknown[][],
  data2: unknown[][],
  col1Index: number,
  col2Index: number,
  valueIndex: number = col2Index + 1,
): { rows: unknown[][]; skippedFirst: number; skippedSecond: number } => {
  if ([col1Index, col2Index, valueIndex].some((index) => !Number.isSafeInteger(index) || index < 0)) {
    throw new Error('Номери колонок повинні бути додатними цілими числами.');
  }
  if (data1.length === 0 || data2.length === 0) {
    throw new Error('Один із вибраних аркушів порожній.');
  }
  const width1 = data1.reduce((width, row) => Math.max(width, row.length), 0);
  const width2 = data2.reduce((width, row) => Math.max(width, row.length), 0);
  if (col1Index >= width1 || col2Index >= width2 || valueIndex >= width2) {
    throw new Error('Одна з вибраних колонок відсутня на аркуші. Перевірте номери колонок.');
  }

  const matches = new Map<string, unknown[]>();
  let skippedSecond = 0;
  data2.slice(1).forEach((row, index) => {
    const key = numericKey(row[col2Index], 2, index + 2);
    if (key === null) {
      skippedSecond++;
      return;
    }
    const values = matches.get(key) ?? [];
    values.push(row[valueIndex]);
    matches.set(key, values);
  });

  const appendValue = (row: unknown[], value: unknown): unknown[] => {
    const result = row.slice();
    result.length = width1;
    result.push(value);
    return result;
  };
  const result = [appendValue(data1[0], 'Phone')];
  let skippedFirst = 0;
  data1.slice(1).forEach((row, index) => {
    const key = numericKey(row[col1Index], 1, index + 2);
    if (key === null) {
      skippedFirst++;
      return;
    }
    for (const value of matches.get(key) ?? []) {
      result.push(appendValue(row, value));
    }
  });
  return { rows: result, skippedFirst, skippedSecond };
};
