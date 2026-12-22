const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '..', 'src/libs/profile.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const profile = { exports: {} };
new Function('module', 'exports', 'Buffer', compiled)(profile, profile.exports, Buffer);
const { parseProfile, parsePassword } = profile.exports;

test('parseProfile нормалізує пробіли й відхиляє некоректні значення', () => {
  assert.deepEqual(
    parseProfile({ fullName: '  Іваненко   Іван ', position: 'Староста', settlement: '' }),
    { fullName: 'Іваненко Іван', position: 'Староста', settlement: '' },
  );
  assert.equal(parseProfile({ fullName: 1, position: '', settlement: '' }), null);
  assert.equal(parseProfile({ fullName: 'а'.repeat(151), position: '', settlement: '' }), null);
  assert.equal(parseProfile({ fullName: '' }), null);
});

test('parseProfile обробляє нові необов’язкові поля без втрати початкових нулів', () => {
  const base = { fullName: '', position: '', settlement: '' };
  assert.deepEqual(parseProfile({
    ...base,
    organization: '  Сільська  рада ',
    katottg: 'UA12345678901234567',
    phone: '+380 00 123 45 67',
    edrpou: '00123456',
    shortName: 'І. Іваненко',
  }), {
    ...base,
    organization: 'Сільська рада',
    katottg: 'UA12345678901234567',
    phone: '+380 00 123 45 67',
    edrpou: '00123456',
    shortName: 'І. Іваненко',
  });
  assert.deepEqual(parseProfile(base), base);
  assert.equal(parseProfile({ ...base, phone: null }), null);
  assert.equal(parseProfile({ ...base, katottg: 'x'.repeat(151) }), null);
  assert.equal(parseProfile({ ...base, edrpou: 12345678 }), null);
});

test('маршрут профілю повертає та зберігає нові поля лише для поточного користувача', async () => {
  const routeSource = fs.readFileSync(path.join(__dirname, '..', 'src/app/api/profile/route.ts'), 'utf8');
  const routeJs = ts.transpileModule(routeSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const route = { exports: {} };
  const user = { email: 'user@example.test', password: 'hash' };
  let currentId = 'owner';
  let update;
  const dependencies = {
    'next-auth': { getServerSession: async () => currentId ? { user: { id: currentId } } : null },
    'next/server': { NextResponse: { json: (body, options) => ({ body, status: options.status }) } },
    '@/app/api/auth/[...nextauth]/authOptions': { authOptions: {} },
    '@/libs/mongodb': { __esModule: true, default: async () => {} },
    '@/libs/profile': profile.exports,
    '@/libs/models/user': {
      __esModule: true,
      default: {
        findById: (id) => ({ lean: async () => id === 'owner' ? user : null }),
        findByIdAndUpdate: (id, value) => ({
          lean: async () => {
            update = { id, value };
            Object.assign(user, value.$set);
            return user;
          },
        }),
      },
    },
  };
  new Function('require', 'module', 'exports', routeJs)(
    (name) => dependencies[name], route, route.exports,
  );
  const initial = await route.exports.GET();
  assert.equal(initial.body.data.organization, '');
  assert.equal(initial.body.data.katottg, '');
  assert.equal(initial.body.data.phone, '');
  assert.equal(initial.body.data.edrpou, '');
  assert.equal(initial.body.data.shortName, '');
  assert.equal('password' in initial.body.data, false);

  const input = {
    fullName: '', position: '', settlement: '',
    organization: 'Рада', katottg: 'UA12345678901234567',
    phone: '+380123456789', edrpou: '00123456', shortName: 'І. Іваненко',
    email: 'other@example.test',
  };
  const result = await route.exports.PATCH({ json: async () => input });
  assert.equal(result.status, 200);
  assert.equal(update.id, 'owner');
  assert.equal(update.value.$set.edrpou, '00123456');
  assert.equal(update.value.$set.organization, 'Рада');
  assert.equal(update.value.$set.katottg, input.katottg);
  assert.equal(update.value.$set.phone, input.phone);
  assert.equal(update.value.$set.shortName, input.shortName);
  assert.equal('email' in update.value.$set, false);
  assert.equal(result.body.data.shortName, input.shortName);

  await route.exports.PATCH({ json: async () => ({ fullName: '', position: '', settlement: '' }) });
  assert.equal('organization' in update.value.$set, false);
  currentId = null;
  assert.equal((await route.exports.GET()).status, 401);
  assert.equal((await route.exports.PATCH({})).status, 401);
});

test('модель користувача зберігає нові поля профілю як рядки', () => {
  const modelSource = fs.readFileSync(path.join(__dirname, '..', 'src/libs/models/user.ts'), 'utf8');
  const modelJs = ts.transpileModule(modelSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', modelJs)(
    (name) => name === './hooks'
      ? { runValidateAtupdate() {}, handlleSaveError() {} }
      : require(name),
    loaded,
    loaded.exports,
  );
  const fields = {
    organization: 'Сільська рада',
    katottg: 'UA12345678901234567',
    phone: '+380123456789',
    edrpou: '00123456',
    shortName: 'І. Іваненко',
  };
  const user = new loaded.exports.default({ email: 'user@example.test', ...fields });
  assert.equal(user.validateSync(), undefined);
  const stored = user.toObject();
  for (const [field, value] of Object.entries(fields)) assert.equal(stored[field], value);
});

test('parsePassword перевіряє довжину нового пароля', () => {
  assert.deepEqual(parsePassword({ newPassword: 'secret1' }), {
    currentPassword: '',
    newPassword: 'secret1',
  });
  assert.equal(parsePassword({ newPassword: '12345' }), null);
  assert.equal(parsePassword({ newPassword: 'a'.repeat(73) }), null);
  assert.equal(parsePassword({ newPassword: 'secret1', currentPassword: 5 }), null);
});
