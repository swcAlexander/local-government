const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '..', 'src/libs/password-reset.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
}).outputText;
const loadedModule = { exports: {} };
new Function('require', 'module', 'exports', compiled)(require, loadedModule, loadedModule.exports);
const { createPasswordResetToken, hashPasswordResetToken, PASSWORD_RESET_TTL_MS } = loadedModule.exports;

test('password reset tokens are random, URL-safe, and stored as one-way hashes', () => {
  const first = createPasswordResetToken();
  const second = createPasswordResetToken();
  assert.match(first.token, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first.token, second.token);
  assert.equal(first.tokenHash, hashPasswordResetToken(first.token));
  assert.notEqual(first.tokenHash, first.token);
  assert.equal(first.tokenHash.length, 64);
});

test('password reset links have a one-hour lifetime', () => {
  assert.equal(PASSWORD_RESET_TTL_MS, 60 * 60 * 1000);
});
