const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { File } = require('node:buffer');
const ts = require('typescript');
const XLSX = require('xlsx');

function load(file) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  vm.runInThisContext(`(function(require, module, exports) { ${compiled}\n})`)(require, module, module.exports);
  return module.exports;
}

const { compareData } = load('src/api/compare/compareData.ts');
const { readXlsxFile } = load('src/api/compare/readXLSX.ts');
const { createXlsxFile } = load('src/api/compare/createXLSX.ts');

function workbookFile(sheet) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Лист');
  return new File([XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' })], 'input.xlsx');
}

function table(rows, columnCount = rows.reduce((width, row) => Math.max(width, row.length), 0)) {
  return { rows, columnCount };
}

test('matches numeric codes and preserves first-file rows without adding columns', () => {
  const first = [
    ['name', 'code', 'other'],
    ['one', '00123'],
    ['large', '9007199254740993', 'value'],
    ['unmatched', 400],
    ['invalid', 'abc'],
    ['zero', 0],
  ];
  const second = [
    ['code', 'other'],
    [123, 'second file 1'],
    ['123.0', 'second file 2'],
    ['9007199254740993', 'second file 3'],
    ['9007199254740992', 'wrong'],
    ['', 'empty'],
  ];
  const result = compareData(table(first), table(second), 1, 0);
  assert.deepEqual(result.rows, [
    ['name', 'code', 'other'],
    ['one', '00123'],
    ['one', '00123'],
    ['large', '9007199254740993', 'value'],
  ]);
  assert.equal(result.skippedFirst, 2);
  assert.equal(result.skippedSecond, 1);
});

test('rejects unsafe numeric codes and invalid or missing columns', () => {
  assert.throws(
    () => compareData(table([['code'], [9007199254740992]]), table([['code'], ['1']]), 0, 0),
    /безпечну точність/,
  );
  assert.throws(() => compareData(table([['code']]), table([['code']]), -1, 0), /додатними/);
  assert.throws(() => compareData(table([['code']]), table([['code']]), 0, 1), /колонка з кодом відсутня/i);
  assert.throws(() => compareData(table([]), table([['code']]), 0, 0), /порожній/);
});

test('reads actual Excel column positions and rejects nonexistent sheets', async () => {
  const sheet = {
    B3: { t: 's', v: 'name' },
    D3: { t: 's', v: 'code' },
    B4: { t: 's', v: 'record' },
    D4: { t: 'n', v: 123 },
    '!ref': 'B3:D4',
  };
  const file = workbookFile(sheet);
  const rows = await readXlsxFile(file, 0);
  assert.equal(rows.rows[0][1], 'name');
  assert.equal(rows.rows[1][3], 123);
  assert.equal(rows.columnCount, 4);
  await assert.rejects(readXlsxFile(file, 1), /Аркуш 2 не знайдено/);
});

test('compares codes without requiring another column in the second file', async () => {
  const first = table([['name', 'code'], ['record', '00123']]);
  const sheet = {
    D1: { t: 's', v: 'code' },
    D2: { t: 'n', v: 123 },
    '!ref': 'A1:E2',
  };
  const second = await readXlsxFile(workbookFile(sheet), 0);
  assert.equal(second.columnCount, 5);
  assert.equal(second.rows[1].length, 4);

  const result = compareData(first, second, 1, 3);
  assert.deepEqual(result.rows, [['name', 'code'], ['record', '00123']]);
  assert.deepEqual(compareData(first, { ...second, columnCount: 4 }, 1, 3).rows, result.rows);
});

test('creates a readable XLSX result with values in the correct columns', async () => {
  const rows = [['name', 'code', 'other'], ['record', 42, 'value']];
  const blob = createXlsxFile(rows);
  const workbook = XLSX.read(await blob.arrayBuffer(), { type: 'array' });
  assert.deepEqual(XLSX.utils.sheet_to_json(workbook.Sheets.Results, { header: 1 }), rows);
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
});
