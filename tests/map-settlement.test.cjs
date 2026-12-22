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
const binding = (value, place = 'https://www.wikidata.org/entity/Q1') => ({
  place: { value: place },
  coord: { value },
});

test('код КАТОТТГ нормалізується та перевіряється перед пошуком', () => {
  assert.equal(helpers.normalizeKatottg(' ua07080130120044346 '), 'UA07080130120044346');
  assert.equal(helpers.normalizeKatottg('UA0708013012004434'), null);
  assert.equal(helpers.normalizeKatottg('UA07080130120044346"'), null);
});

test('близькі координати одного населеного пункту приймаються незалежно від порядку', () => {
  assert.deepEqual(helpers.parseSettlementResults({ results: { bindings: [
    binding('Point(25.800833333 51.166388888)'),
  ] } }), { status: 'found', latitude: 51.166388888, longitude: 25.800833333 });
  const close = [
    binding('Point(35.443057468 46.950210908)'),
    binding('Point(35.44 46.95)'),
  ];
  const expected = { status: 'found', latitude: 46.95, longitude: 35.44 };
  assert.deepEqual(helpers.parseSettlementResults({ results: { bindings: close } }), expected);
  assert.deepEqual(helpers.parseSettlementResults({ results: { bindings: close.reverse() } }), expected);
  assert.equal(helpers.parseSettlementResults({ results: { bindings: [
    binding('Point(0 0)'), binding('Point(0.0269 0)'),
  ] } }).status, 'found');
});

test('віддалені точки, різні записи і переповнений результат залишаються неоднозначними', () => {
  assert.deepEqual(helpers.parseSettlementResults({ results: { bindings: [] } }), { status: 'not-found' });
  assert.equal(helpers.parseSettlementResults({ results: { bindings: [
    binding('Point(0 0)'), binding('Point(0.0271 0)'),
  ] } }).status, 'ambiguous');
  assert.equal(helpers.parseSettlementResults({ results: { bindings: [
    binding('Point(0 0)'), binding('Point(0.02 0)'), binding('Point(0.04 0)'),
  ] } }).status, 'ambiguous');
  assert.equal(helpers.parseSettlementResults({ results: { bindings: [
    binding('Point(0 0)'), binding('Point(0 0)', 'https://www.wikidata.org/entity/Q2'),
  ] } }).status, 'ambiguous');
  assert.equal(helpers.parseSettlementResults({ results: { bindings: Array(21).fill(binding('Point(0 0)')) } }).status, 'ambiguous');
  assert.throws(() => helpers.parseSettlementResults({ results: { bindings: [binding('Point(200 51)')] } }));
  assert.throws(() => helpers.parseSettlementResults({ results: { bindings: [{ coord: { value: 'Point(0 0)' } }] } }));
  assert.throws(() => helpers.parseSettlementResults({ results: {} }));
});

test('резервна точка дійсна лише для відповідного профілю та коректних координат', () => {
  const manual = { latitude: 51.1, longitude: 25.8, katottg: 'UA07080130120044346', settlement: 'Куликовичі' };
  assert.deepEqual(helpers.getManualMapLocation({
    katottg: ' ua07080130120044346 ', settlement: ' куликовичі ', manualMapLocation: manual,
  }), { latitude: 51.1, longitude: 25.8 });
  assert.equal(helpers.getManualMapLocation({ katottg: 'UA00000000000000000', settlement: 'Куликовичі', manualMapLocation: manual }), null);
  assert.equal(helpers.getManualMapLocation({ katottg: manual.katottg, settlement: 'Інше село', manualMapLocation: manual }), null);
  assert.equal(helpers.getManualMapLocation({ katottg: manual.katottg, settlement: manual.settlement, manualMapLocation: { ...manual, latitude: 91 } }), null);
  assert.equal(helpers.parseMapPoint({ latitude: '51', longitude: 25 }), null);
  assert.equal(helpers.parseMapPoint({ latitude: 51, longitude: Infinity }), null);
});

test('маршрут використовує лише код власного профілю і обробляє відсутні дані та помилки', async () => {
  let userId = 'owner';
  let code = ' ua07080130120044346 ';
  let settlement = 'Куликовичі';
  let manual;
  let updated = true;
  let lastUpdate;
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
        return { select: () => ({ lean: async () => ({ katottg: code, settlement, manualMapLocation: manual }) }) };
      }, findOneAndUpdate: async (filter, update) => {
        lastUpdate = { filter, update };
        if (!updated) return null;
        manual = update.$set.manualMapLocation;
        return { _id: 'owner' };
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
  assert.match(requestedUrl.searchParams.get('query'), /LIMIT 21/);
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
  const saved = await route.PUT({ json: async () => ({ latitude: 51.2, longitude: 25.9, owner: 'other' }) });
  assert.equal(saved.status, 200);
  assert.deepEqual(lastUpdate.filter, { _id: 'owner', katottg: code, settlement });
  assert.deepEqual(manual, { latitude: 51.2, longitude: 25.9, katottg: code, settlement });
  assert.deepEqual((await route.GET()).body, {
    status: 'found', latitude: 51.2, longitude: 25.9, source: 'manual', reason: 'not-found',
  });
  response = { ok: true, json: async () => ({ results: { bindings: [binding('Point(25.8 51.1)')] } }) };
  assert.deepEqual((await route.GET()).body, { status: 'found', latitude: 51.1, longitude: 25.8 });
  response = { ok: true, json: async () => ({ results: { bindings: [] } }) };
  settlement = 'Інший населений пункт';
  assert.equal((await route.GET()).body.status, 'not-found');
  settlement = 'Куликовичі';
  assert.equal((await route.PUT({ json: async () => ({ latitude: 91, longitude: 25 }) })).status, 400);
  updated = false;
  assert.equal((await route.PUT({ json: async () => ({ latitude: 51, longitude: 25 }) })).status, 409);
  userId = null;
  assert.equal((await route.PUT({})).status, 401);
  userId = 'owner';
  response = { ok: false, status: 429 };
  const originalError = console.error;
  try {
    console.error = () => {};
    assert.deepEqual((await route.GET()).body, {
      status: 'found', latitude: 51.2, longitude: 25.9, source: 'manual', reason: 'unavailable',
    });
    manual = undefined;
    assert.equal((await route.GET()).status, 503);
  } finally {
    console.error = originalError;
  }

  code = '';
  settlement = '';
  updated = true;
  assert.equal((await route.PUT({ json: async () => ({ latitude: 50, longitude: 30 }) })).status, 200);
  assert.deepEqual((await route.GET()).body, {
    status: 'found', latitude: 50, longitude: 30, source: 'manual', reason: 'missing',
  });
  code = 'incorrect';
  assert.equal((await route.GET()).body.status, 'invalid');
});

test('модель профілю зберігає резервну точку без створення окремого документа', () => {
  const model = load(['src', 'libs', 'models', 'user.ts'], {
    './hooks': { runValidateAtupdate() {}, handlleSaveError() {} },
  }).default;
  const point = { latitude: 51.1, longitude: 25.8, katottg: 'UA07080130120044346', settlement: 'Куликовичі' };
  const user = new model({ email: 'user@example.test', manualMapLocation: point });
  assert.equal(user.validateSync(), undefined);
  assert.deepEqual(user.toObject().manualMapLocation, point);
  const oldUser = new model({ email: 'old@example.test' });
  assert.equal(oldUser.validateSync(), undefined);
  assert.equal(oldUser.manualMapLocation, undefined);
});
