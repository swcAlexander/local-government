const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const mongoose = require('mongoose');

const root = path.join(__dirname, '..');
function load(file, dependencies) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const loadedModule = { exports: {} };
  vm.runInThisContext(`(function(require, module, exports) { ${compiled}\n})`, { filename: file })(
    (name) => {
      if (Object.hasOwn(dependencies, name)) return dependencies[name];
      return require(name);
    },
    loadedModule,
    loadedModule.exports,
  );
  return loadedModule.exports;
}

const hooks = load('src/libs/models/hooks.ts', {});
const Household = load('src/libs/models/object.ts', { './hooks': hooks }).default;
const householdId = new mongoose.Types.ObjectId().toString();
const ownerId = new mongoose.Types.ObjectId().toString();
const otherId = new mongoose.Types.ObjectId().toString();
let userId = ownerId;
let household;
let calls;
let saves;

const dependencies = {
  'next-auth': { getServerSession: async () => userId ? { user: { id: userId } } : null },
  'next/server': { NextResponse: { json: (body, options) => ({ body, status: options.status }) } },
  '@/app/api/auth/[...nextauth]/authOptions': { authOptions: {} },
  '@/libs/mongodb': { __esModule: true, default: async () => {} },
  '@/libs/models/object': { __esModule: true, default: Household },
};
const objectRoutes = load('src/app/api/objects/[id]/route.ts', dependencies);
const memberRoutes = load('src/app/api/objects/[id]/members/[memberId]/route.ts', dependencies);

function reset() {
  userId = ownerId;
  calls = [];
  saves = 0;
  household = new Household({
    _id: householdId,
    owner: ownerId,
    account: '1',
    year: 2000,
    totalArea: 40,
    ground: {},
    householdMembers: [
      { surname: 'Перший', name: 'Іван', fatherName: 'Іванович', birthday: '1990-01-01', dateOfRegistration: '2000-01-01', isOwner: true },
      { surname: 'Другий', name: 'Петро', fatherName: 'Петрович', birthday: '1991-01-01', dateOfRegistration: '2001-01-01', dateOfDischarge: '2020-01-01' },
    ],
  });
  household.save = async () => { saves++; return household; };
  Household.findOne = async (filter) => {
    calls.push(filter);
    return filter._id === householdId && filter.owner === ownerId ? household : null;
  };
  Household.findOneAndUpdate = async (filter, update) => {
    calls.push({ filter, update });
    return filter._id === householdId && filter.owner === ownerId ? household : null;
  };
}

function request(data) {
  return new Request('http://localhost', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

test('господарство доступне лише авторизованому власнику облікового запису', async () => {
  reset();
  const context = { params: { id: householdId } };
  userId = null;
  assert.equal((await objectRoutes.GET(null, context)).status, 401);
  assert.equal((await objectRoutes.PUT(request({ year: 2020 }), context)).status, 401);
  assert.equal(calls.length, 0);
  userId = otherId;
  assert.equal((await objectRoutes.GET(null, context)).status, 404);
  assert.equal((await objectRoutes.PUT(request({ year: 2020 }), context)).status, 404);
  userId = ownerId;
  assert.equal((await objectRoutes.GET(null, context)).status, 200);
  assert.equal((await objectRoutes.PUT(request({ year: 2020 }), context)).status, 200);
  assert.deepEqual(calls.at(-1), {
    filter: { _id: householdId, owner: ownerId },
    update: { $set: { year: 2020 } },
  });
});

test('оновлення господарства не дозволяє підмінити власника або використовувати оператори', async () => {
  reset();
  const context = { params: { id: householdId } };
  assert.equal((await objectRoutes.PUT(request({ owner: otherId }), context)).status, 400);
  assert.equal((await objectRoutes.PUT(request({ $set: { owner: otherId } }), context)).status, 400);
  assert.equal((await objectRoutes.GET(null, { params: { id: 'bad' } })).status, 400);
  assert.equal(calls.length, 0);
});

test('редагування оновлює мешканця, очищає дату та переносить позначку власника', async () => {
  reset();
  const memberId = household.householdMembers[1]._id.toString();
  const result = await memberRoutes.PUT(request({
    surname: ' Другий ', name: 'Петро', fatherName: 'Петрович',
    birthday: '1991-01-01', dateOfRegistration: '2001-01-01',
    dateOfDischarge: '', isOwner: true,
  }), { params: { id: householdId, memberId } });
  assert.equal(result.status, 200);
  assert.equal(saves, 1);
  assert.equal(household.householdMembers[0].isOwner, false);
  assert.equal(household.householdMembers[1].isOwner, true);
  assert.equal(household.householdMembers[1].surname, 'Другий');
  assert.equal(household.householdMembers[1].dateOfDischarge, undefined);
});

test('редагування та видалення не змінюють чужі або відсутні записи', async () => {
  reset();
  const context = { params: { id: householdId, memberId: household.householdMembers[0]._id.toString() } };
  const data = {
    surname: 'Тест', name: 'Іван', fatherName: 'Іванович',
    birthday: '1990-01-01', dateOfRegistration: '2000-01-01', isOwner: false,
  };
  userId = null;
  assert.equal((await memberRoutes.PUT(request(data), context)).status, 401);
  assert.equal((await memberRoutes.DELETE(null, context)).status, 401);
  userId = otherId;
  assert.equal((await memberRoutes.PUT(request(data), context)).status, 404);
  assert.equal((await memberRoutes.DELETE(null, context)).status, 404);
  userId = ownerId;
  context.params.memberId = new mongoose.Types.ObjectId().toString();
  assert.equal((await memberRoutes.PUT(request(data), context)).status, 404);
  assert.equal((await memberRoutes.DELETE(null, context)).status, 404);
  assert.equal(saves, 0);
});

test('некоректний запис не зберігається, видалення прибирає лише вибраного мешканця', async () => {
  reset();
  const memberId = household.householdMembers[0]._id.toString();
  const context = { params: { id: householdId, memberId } };
  const response = await memberRoutes.PUT(request({
    surname: 'Тест', name: 'Іван', fatherName: 'Іванович',
    birthday: 'invalid', dateOfRegistration: '2000-01-01', isOwner: false,
  }), context);
  assert.equal(response.status, 400);
  assert.equal(saves, 0);
  reset();
  const selected = household.householdMembers[0]._id.toString();
  const remaining = household.householdMembers[1]._id.toString();
  assert.equal((await memberRoutes.DELETE(null, { params: { id: householdId, memberId: selected } })).status, 200);
  assert.equal(saves, 1);
  assert.deepEqual(household.householdMembers.map((member) => member._id.toString()), [remaining]);
});
