const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { File } = require('node:buffer');
const ts = require('typescript');
const { PDFDocument } = require('pdf-lib');
const JSZip = require('jszip');

const source = fs.readFileSync(path.join(__dirname, '../src/api/pdf/pdfTools.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
}).outputText;
const loaded = { exports: {} };
vm.runInThisContext(`(function(require, module, exports) { ${compiled}\n})`)(
  (name) => {
    if (name === './pdfRenderer') {
      return { renderPdfPages: () => { throw new Error('Unexpected browser renderer call'); } };
    }
    return require(name);
  },
  loaded,
  loaded.exports,
);
const { parsePageRanges, processPdfTool } = loaded.exports;

async function makePdf(name, widths, options = {}) {
  const pdf = await PDFDocument.create();
  widths.forEach((width) => pdf.addPage([width, 400]));
  if (options.largeMetadata) pdf.setTitle('compressible metadata '.repeat(4000));
  const data = await pdf.save({ useObjectStreams: !options.largeMetadata });
  return new File([data], name, { type: 'application/pdf' });
}

async function pageWidths(data) {
  return (await PDFDocument.load(data)).getPages().map((page) => page.getWidth());
}

test('page ranges preserve requested order and reject invalid or out-of-range values', () => {
  assert.deepEqual(parsePageRanges('3, 1-2', 3), [[2], [0, 1]]);
  for (const range of ['', '1,', '0', '3-2', '1-4', '1.5', '1--2', '999999999999999999']) {
    assert.throws(() => parsePageRanges(range, 3));
  }
});

test('merging uses the selected file order and requires at least two files', async () => {
  const first = await makePdf('first.pdf', [100, 200]);
  const second = await makePdf('second.pdf', [300]);
  await assert.rejects(processPdfTool('merge', [first], '', 'lossless'), /щонайменше два/);
  const result = await processPdfTool('merge', [second, first], '', 'lossless');
  assert.equal(result.name, 'merged.pdf');
  assert.deepEqual(await pageWidths(await result.blob.arrayBuffer()), [300, 100, 200]);
});

test('splitting produces a ZIP with one PDF per range, or a PDF for one range', async () => {
  const file = await makePdf('source.pdf', [100, 200, 300]);
  const archive = await processPdfTool('split', [file], '1-2, 3', 'lossless');
  assert.equal(archive.name, 'source-parts.zip');
  const zip = await JSZip.loadAsync(await archive.blob.arrayBuffer());
  assert.deepEqual(Object.keys(zip.files), ['source-part-1.pdf', 'source-part-2.pdf']);
  assert.deepEqual(await pageWidths(await zip.file('source-part-1.pdf').async('uint8array')), [100, 200]);
  assert.deepEqual(await pageWidths(await zip.file('source-part-2.pdf').async('uint8array')), [300]);
  const single = await processPdfTool('split', [file], '2', 'lossless');
  assert.equal(single.name, 'source-part-1.pdf');
  assert.deepEqual(await pageWidths(await single.blob.arrayBuffer()), [200]);
});

test('lossless compression preserves page dimensions and reports an actual reduction', async () => {
  const file = await makePdf('source.pdf', [100, 200], { largeMetadata: true });
  const result = await processPdfTool('compress', [file], '', 'lossless');
  assert.ok(result.blob.size < file.size);
  assert.deepEqual(await pageWidths(await result.blob.arrayBuffer()), [100, 200]);
});

test('JPEG conversion preserves file order and accounts for EXIF orientation', async () => {
  const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAbEAEAAAcAAAAAAAAAAAAAAAAAAQIEBTRzsf/EABUBAQEAAAAAAAAAAAAAAAAAAAQI/8QAHBEAAAYDAAAAAAAAAAAAAAAAAAEDNHKxAgQF/9oADAMBAAIRAxEAPwCB3DPqds3YgKF5zRKONEBb7pWR2Y//2Q==', 'base64');
  const exif = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex');
  const rotated = Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]);
  const files = [new File([rotated], 'rotated.jpg'), new File([jpeg], 'normal.jpg')];
  const result = await processPdfTool('jpegToPdf', files, '', 'lossless');
  const output = await result.blob.arrayBuffer();
  assert.equal(Buffer.from(output).includes(Buffer.from('Exif\0\0')), false);
  const pdf = await PDFDocument.load(output);
  assert.deepEqual(pdf.getPages().map((page) => page.getSize()), [
    { width: 1, height: 2 },
    { width: 2, height: 1 },
  ]);
});
