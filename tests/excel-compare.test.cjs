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

test('matches numeric codes, skips headers, preserves duplicates and uses selected phone column', () => {
  const first = [
    ['name', 'code', 'other'],
    ['one', '00123'],
    ['large', '9007199254740993', 'value'],
    ['unmatched', 400],
    ['invalid', 'abc'],
    ['zero', 0],
  ];
  const second = [
    ['code', 'default phone', 'chosen phone'],
    [123, 'default', 'chosen 1'],
    ['123.0', 'default 2', 'chosen 2'],
    ['9007199254740993', 'default 3', 'chosen 3'],
    ['9007199254740992', 'wrong', 'wrong'],
    ['', 'empty', 'empty'],
  ];
  const result = compareData(first, second, 1, 0, 2);
  assert.deepEqual(result.rows, [
    ['name', 'code', 'other', 'Phone'],
    ['one', '00123', , 'chosen 1'],
    ['one', '00123', , 'chosen 2'],
    ['large', '9007199254740993', 'value', 'chosen 3'],
  ]);
  assert.equal(result.skippedFirst, 2);
  assert.equal(result.skippedSecond, 1);
  assert.equal(compareData(first, second, 1, 0).rows[1][3], 'default');
});

test('rejects unsafe numeric codes and invalid or missing columns', () => {
  assert.throws(
    () => compareData([['code'], [9007199254740992]], [['code', 'phone'], ['1', 'x']], 0, 0),
    /безпечну точність/,
  );
  assert.throws(() => compareData([['code']], [['code', 'phone']], -1, 0), /додатними/);
  assert.throws(() => compareData([['code']], [['code']], 0, 0), /колонок/);
  assert.throws(() => compareData([], [['code', 'phone']], 0, 0), /порожній/);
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
  assert.equal(rows[0][1], 'name');
  assert.equal(rows[1][3], 123);
  await assert.rejects(readXlsxFile(file, 1), /Аркуш 2 не знайдено/);
});

test('creates a readable XLSX result with values in the correct columns', async () => {
  const rows = [['name', 'code', 'Phone'], ['record', 42, '012345']];
  const blob = createXlsxFile(rows);
  const workbook = XLSX.read(await blob.arrayBuffer(), { type: 'array' });
  assert.deepEqual(XLSX.utils.sheet_to_json(workbook.Sheets.Results, { header: 1 }), rows);
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
});
