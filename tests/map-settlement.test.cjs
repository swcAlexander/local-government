const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', ...file), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const result = { exports: {} };
  new Function('require', 'module', 'exports', 'fetch', compiled)(
    (name) => Object.hasOwn(dependencies, name) ? dependencies[name] : require(name),
    result,
    result.exports,
    dependencies.fetch ?? fetch,
  );
  return result.exports;
}

const helpers = load(['src', 'libs', 'mapSettlement.ts']);
const binding = (value) => ({ coord: { value } });

test('код КАТОТТГ нормалізується та перевіряється перед пошуком', () => {
  assert.equal(helpers.normalizeKatottg(' ua07080130120044346 '), 'UA07080130120044346');
  assert.equal(helpers.normalizeKatottg('UA0708013012004434'), null);
  assert.equal(helpers.normalizeKatottg('UA07080130120044346"'), null);
});

test('координати з Wikidata повертаються лише для одного коректного результату', () => {
  assert.deepEqual(helpers.parseSettlementResults({ results: { bindings: [
    binding('Point(25.800833333 51.166388888)'),
  ] } }), { status: 'found', latitude: 51.166388888, longitude: 25.800833333 });
  assert.deepEqual(helpers.parseSettlementResults({ results: { bindings: [] } }), { status: 'not-found' });
  assert.deepEqual(helpers.parseSettlementResults({ results: { bindings: [binding('a'), binding('b')] } }), { status: 'ambiguous' });
  assert.throws(() => helpers.parseSettlementResults({ results: { bindings: [binding('Point(200 51)')] } }));
  assert.throws(() => helpers.parseSettlementResults({ results: {} }));
});

test('маршрут використовує лише код власного профілю і обробляє відсутні дані та помилки', async () => {
  let userId = 'owner';
  let code = ' ua07080130120044346 ';
  let requestedUrl;
  let requests = 0;
  let response = { ok: true, json: async () => ({ results: { bindings: [binding('Point(25.8 51.1)')] } }) };
  const route = load(['src', 'app', 'api', 'map', 'settlement', 'route.ts'], {
    'next-auth': { getServerSession: async () => userId ? { user: { id: userId } } : null },
    'next/server': { NextResponse: { json: (body, options) => ({ body, status: options.status ?? 200 }) } },
    '@/app/api/auth/[...nextauth]/authOptions': { authOptions: {} },
    '@/libs/mongodb': { __esModule: true, default: async () => {} },
    '@/libs/models/user': {
      __esModule: true,
      default: { findById: (id) => {
        assert.equal(id, 'owner');
        return { select: () => ({ lean: async () => ({ katottg: code }) }) };
      } },
    },
    '@/libs/mapSettlement': helpers,
    fetch: async (url) => {
      requests++;
      requestedUrl = url;
      return response;
    },
  });
  const found = await route.GET();
  assert.deepEqual(found.body, { status: 'found', latitude: 51.1, longitude: 25.8 });
  assert.match(requestedUrl.searchParams.get('query'), /UA07080130120044346/);
  assert.match(requestedUrl.searchParams.get('query'), /wd:Q486972/);
  assert.equal(requests, 1);
  code = '';
  assert.equal((await route.GET()).body.status, 'missing');
  code = 'invalid';
  assert.equal((await route.GET()).body.status, 'invalid');
  assert.equal(requests, 1);
  userId = null;
  assert.equal((await route.GET()).status, 401);
  userId = 'owner';
  code = 'UA07080130120044346';
  response = { ok: true, json: async () => ({ results: { bindings: [] } }) };
  assert.equal((await route.GET()).body.status, 'not-found');
  response = { ok: false, status: 429 };
  const originalError = console.error;
  try {
    console.error = () => {};
    assert.equal((await route.GET()).status, 503);
  } finally {
    console.error = originalError;
  }
});
