import * as XLSX from 'xlsx';
import type { SpreadsheetData } from './compareData';

export const readXlsxFile = async (file: File, sheetIndex: number): Promise<SpreadsheetData> => {
  let workbook: XLSX.WorkBook;
  try {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
      throw new Error('Not an XLSX archive');
    }
    workbook = XLSX.read(buffer, { type: 'array' });
  } catch (error) {
    console.error('Excel file read failed:', error);
    throw new Error(`Не вдалося прочитати «${file.name}». Оберіть коректний файл XLSX.`);
  }
  if (!Number.isInteger(sheetIndex) || sheetIndex < 0 || sheetIndex >= workbook.SheetNames.length) {
    throw new Error(`Аркуш ${sheetIndex + 1} не знайдено у файлі «${file.name}» (аркушів: ${workbook.SheetNames.length}).`);
  }
  const sheet = workbook.Sheets[workbook.SheetNames[sheetIndex]];
  if (!sheet['!ref']) return { rows: [], columnCount: 0 };
  const range = XLSX.utils.decode_range(sheet['!ref']);
  range.s.c = 0;
  return {
    rows: XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, range }),
    columnCount: range.e.c + 1,
  };
};
