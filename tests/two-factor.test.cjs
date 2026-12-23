const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { generateSync } = require('otplib');

function load(relative, dependencies) {
  const source = fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const result = { exports: {} };
  new Function('require', 'module', 'exports', js)(
    (name) => Object.hasOwn(dependencies, name) ? dependencies[name] : require(name),
    result, result.exports,
  );
  return result.exports;
}

function database() {
  const user = { _id: 'owner', email: 'user@example.test', authVersion: 0, twoFactorEnabled: false };
  function matches(record, query) {
    return Object.entries(query).every(([key, condition]) => {
      if (key === '$or') return condition.some((part) => matches(record, part));
      if (key === '$and') return condition.every((part) => matches(record, part));
      const actual = record[key];
      if (condition && typeof condition === 'object' && !(condition instanceof Date)) {
        return Object.entries(condition).every(([op, expected]) => {
          if (op === '$exists') return (actual !== undefined) === expected;
          if (op === '$lt') return actual !== undefined && actual < expected;
          if (op === '$lte') return actual !== undefined && actual <= expected;
          if (op === '$gt') return actual !== undefined && actual > expected;
          throw new Error(`Unknown operator ${op}`);
        });
      }
      return Array.isArray(actual) ? actual.includes(condition) : actual === condition;
    });
  }
  const model = {
    findById(id) {
      return { select() { return this; }, async lean() { return id === user._id ? { ...user } : null; } };
    },
    async findOneAndUpdate(query, update) {
      if (!matches(user, query)) return null;
      Object.assign(user, update.$set);
      for (const [key, value] of Object.entries(update.$inc || {})) user[key] = (user[key] || 0) + value;
      for (const key of Object.keys(update.$unset || {})) delete user[key];
      for (const [key, value] of Object.entries(update.$pull || {})) user[key] = user[key].filter((item) => item !== value);
      return { ...user };
    },
  };
  return { user, model };
}

function factorFor(db) {
  return load('src/libs/two-factor.ts', {
    mongoose: { __esModule: true, default: { connection: { readyState: 1 } } },
    '@/libs/mongodb': { __esModule: true, default: async () => {} },
    '@/libs/models/user': { __esModule: true, default: db.model },
  });
}

test('недоступна база не вважається успішним підключенням для авторизації', async () => {
  const factor = load('src/libs/two-factor.ts', {
    mongoose: { __esModule: true, default: { connection: { readyState: 0 } } },
    '@/libs/mongodb': { __esModule: true, default: async () => {} },
    '@/libs/models/user': { __esModule: true, default: {} },
  });
  await assert.rejects(() => factor.connectAuthDB(), /database unavailable/);
});

test('2FA шифрує секрет, відкликає сесії та одноразово приймає TOTP і резервний код', async () => {
  process.env.TWO_FACTOR_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  const db = database();
  const factor = factorFor(db);
  const setup = await factor.createTwoFactorSetup('owner', 'session', db.user.email);
  assert.match(setup.qrCode, /^data:image\/png;base64,/);
  const currentCode = generateSync({ secret: setup.secret });
  assert.equal(await factor.enableTwoFactor('owner', 'wrong-session', 0, setup.setup, currentCode), null);
  const codes = await factor.enableTwoFactor('owner', 'session', 0, setup.setup, currentCode);
  assert.equal(codes.length, 10);
  assert.equal(db.user.authVersion, 1);
  assert.equal(db.user.twoFactorEnabled, true);
  assert.notEqual(db.user.twoFactorSecret, setup.secret);
  assert.equal(db.user.twoFactorRecoveryCodes.includes(codes[0]), false);
  assert.equal(await factor.verifyTwoFactor('owner', 1, currentCode), false);
  const nextCode = generateSync({ secret: setup.secret, epoch: Math.floor(Date.now() / 1000) + 30 });
  assert.equal(await factor.verifyTwoFactor('owner', 1, nextCode), true);
  assert.equal(await factor.verifyTwoFactor('owner', 1, nextCode), false);
  db.user.twoFactorAttemptWindow = new Date(Date.now() - 6 * 60 * 1000);
  assert.equal(await factor.verifyTwoFactor('owner', 1, codes[0]), true);
  assert.equal(await factor.verifyTwoFactor('owner', 1, codes[0]), false);
  const simultaneous = await Promise.all([
    factor.verifyTwoFactor('owner', 1, codes[1]),
    factor.verifyTwoFactor('owner', 1, codes[1]),
  ]);
  assert.deepEqual(simultaneous.sort(), [false, true]);
  db.user.twoFactorAttemptWindow = new Date(Date.now() - 6 * 60 * 1000);
  assert.equal(await factor.verifyTwoFactor('owner', 1, codes[2], true), true);
  assert.equal(db.user.authVersion, 2);
  assert.equal(db.user.twoFactorEnabled, false);
  assert.equal(db.user.twoFactorSecret, undefined);
});

test('спроби другого фактора обмежені для всіх сесій облікового запису', async () => {
  process.env.TWO_FACTOR_ENCRYPTION_KEY = Buffer.alloc(32, 8).toString('base64');
  const db = database();
  const factor = factorFor(db);
  const setup = await factor.createTwoFactorSetup('owner', 'session', db.user.email);
  const codes = await factor.enableTwoFactor('owner', 'session', 0, setup.setup, generateSync({ secret: setup.secret }));
  for (let i = 0; i < 4; i++) assert.equal(await factor.verifyTwoFactor('owner', 1, 'wrong'), false);
  assert.equal(await factor.verifyTwoFactor('owner', 1, codes[0]), false);
  db.user.twoFactorAttemptWindow = new Date(Date.now() - 6 * 60 * 1000);
  assert.equal(await factor.verifyTwoFactor('owner', 1, codes[0]), true);
});

test('сесія до другого фактора не має доступу і старі версії відкликаються', async () => {
  const db = database();
  db.user.twoFactorEnabled = true;
  db.user.authVersion = 1;
  let valid = false;
  const auth = load('src/app/api/auth/[...nextauth]/authOptions.ts', {
    'next-auth/providers/credentials': { __esModule: true, default: (options) => options },
    'next-auth/providers/google': { __esModule: true, default: (options) => options },
    '@/libs/models/user': { __esModule: true, default: db.model },
    '@/libs/two-factor': { connectAuthDB: async () => {}, verifyTwoFactor: async () => valid },
  }).authOptions;
  for (const provider of ['credentials', 'google']) {
    const token = await auth.callbacks.jwt({ token: {}, user: { id: 'owner' }, account: { provider } });
    const pending = await auth.callbacks.session({ session: { user: {} }, token });
    assert.equal(pending.user.id, '');
    assert.equal(pending.twoFactorRequired, true);
    await auth.callbacks.jwt({ token, trigger: 'update', session: { twoFactorCode: 'bad' } });
    assert.equal(token.twoFactorRequired, true);
    valid = true;
    await auth.callbacks.jwt({ token, trigger: 'update', session: { twoFactorCode: 'good' } });
    assert.equal((await auth.callbacks.session({ session: { user: {} }, token })).user.id, 'owner');
    db.user.authVersion++;
    await assert.rejects(() => auth.callbacks.jwt({ token }), /revoked/);
    valid = false;
  }
  await assert.rejects(() => auth.callbacks.jwt({ token: { id: 'owner' } }), /revoked/);
  db.user.twoFactorEnabled = false;
  const unprotected = await auth.callbacks.jwt({ token: {}, user: { id: 'owner' } });
  assert.equal((await auth.callbacks.session({ session: { user: {} }, token: unprotected })).user.id, 'owner');
  db.user.twoFactorEnabled = true;
  const expired = await auth.callbacks.jwt({ token: {}, user: { id: 'owner' } });
  expired.firstFactorAt -= 6 * 60 * 1000;
  await assert.rejects(() => auth.callbacks.jwt({ token: expired }), /expired/);
});

test('перший фактор пароля та Google запускає однакову перевірку 2FA', async () => {
  const db = database();
  db.user.password = 'hash';
  db.user.twoFactorEnabled = true;
  db.user.authVersion = 2;
  db.user.save = async () => {};
  db.model.findOne = async () => db.user;
  const auth = load('src/app/api/auth/[...nextauth]/authOptions.ts', {
    'next-auth/providers/credentials': { __esModule: true, default: (options) => options },
    'next-auth/providers/google': { __esModule: true, default: (options) => options },
    bcryptjs: { __esModule: true, default: { compare: async (password) => password === 'correct' } },
    '@/libs/models/user': { __esModule: true, default: db.model },
    '@/libs/two-factor': { connectAuthDB: async () => {}, verifyTwoFactor: async () => false },
  }).authOptions;
  assert.equal(await auth.providers[0].authorize({ email: db.user.email, password: 'bad' }), null);
  const credentialsUser = await auth.providers[0].authorize({ email: db.user.email, password: 'correct' });
  const googleUser = {};
  assert.equal(await auth.callbacks.signIn({
    account: { provider: 'google', providerAccountId: 'google-id' },
    profile: { email: db.user.email },
    user: googleUser,
  }), true);
  for (const user of [credentialsUser, googleUser]) {
    const token = await auth.callbacks.jwt({ token: {}, user });
    assert.equal(token.twoFactorRequired, true);
    assert.equal((await auth.callbacks.session({ session: { user: {} }, token })).user.id, '');
  }
});

test('часткова сесія не має доступу до профілю', async () => {
  const route = load('src/app/api/profile/route.ts', {
    'next-auth': { getServerSession: async () => ({ user: { id: '' }, twoFactorRequired: true }) },
    'next/server': { NextResponse: { json: (body, options) => ({ body, status: options.status }) } },
    '@/app/api/auth/[...nextauth]/authOptions': { authOptions: {} },
    '@/libs/mongodb': { __esModule: true, default: async () => { throw new Error('Unexpected database access'); } },
    '@/libs/models/user': { __esModule: true, default: {} },
    '@/libs/profile': { parseProfile: () => ({}) },
  });
  assert.equal((await route.GET()).status, 401);
  assert.equal((await route.PATCH({})).status, 401);
});

test('налаштування 2FA вимагає повної та нещодавньої сесії і не приймає чужий origin', async () => {
  let session = { user: { id: '' }, twoFactorRequired: true };
  let calls = 0;
  const route = load('src/app/api/profile/two-factor/route.ts', {
    'next-auth': { getServerSession: async () => session },
    'next/server': { NextResponse: { json: (body, options) => ({ body, status: options.status || 200 }) } },
    '@/app/api/auth/[...nextauth]/authOptions': { authOptions: {} },
    '@/libs/models/user': { __esModule: true, default: {
      findById: () => ({ select() { return this; }, async lean() { return { email: 'user@example.test' }; } }),
    } },
    '@/libs/two-factor': {
      connectAuthDB: async () => { calls++; },
      createTwoFactorSetup: async () => ({ setup: 'encrypted' }),
      enableTwoFactor: async () => ['recovery-code'],
      verifyTwoFactor: async () => true,
    },
  });
  const request = (origin = 'https://example.test') => ({
    url: 'https://example.test/api/profile/two-factor',
    headers: new Headers({ origin, 'content-type': 'application/json' }),
    json: async () => ({ action: 'setup' }),
  });
  assert.equal((await route.POST(request('https://other.test'))).status, 400);
  assert.equal((await route.POST(request())).status, 401);
  assert.equal(calls, 0);
  session = { user: { id: 'owner' }, authSessionId: 'session', authVersion: 0 };
  assert.equal((await route.POST(request())).status, 403);
  session.twoFactorCanConfigure = true;
  assert.equal((await route.POST(request())).body.setup, 'encrypted');
});

test('скидання пароля не вимикає 2FA і не прибирає резервні коди', async () => {
  const user = { twoFactorEnabled: true, twoFactorSecret: 'encrypted', twoFactorRecoveryCodes: ['hash'] };
  const route = load('src/app/api/auth/reset-password/route.ts', {
    'next/server': { NextResponse: { json: (body, options) => ({ body, status: options.status }) } },
    bcryptjs: { __esModule: true, default: { hash: async () => 'new-hash' } },
    '@/libs/mongodb': { __esModule: true, default: async () => {} },
    '@/libs/models/user': {
      __esModule: true,
      default: { findOneAndUpdate: async (_query, update) => {
        Object.assign(user, update.$set);
        for (const key of Object.keys(update.$unset)) delete user[key];
        return user;
      } },
    },
    '@/libs/profile': { parsePassword: () => ({ newPassword: 'new-password' }) },
    '@/libs/password-reset': { hashPasswordResetToken: () => 'reset-hash' },
  });
  const response = await route.POST({ json: async () => ({ token: 'A'.repeat(43), newPassword: 'new-password' }) });
  assert.equal(response.status, 200);
  assert.equal(user.password, 'new-hash');
  assert.equal(user.twoFactorEnabled, true);
  assert.equal(user.twoFactorSecret, 'encrypted');
  assert.deepEqual(user.twoFactorRecoveryCodes, ['hash']);
});
