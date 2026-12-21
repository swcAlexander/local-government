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
let updateOptions;

const dependencies = {
  'next-auth': { getServerSession: async () => userId ? { user: { id: userId } } : null },
  'next/server': { NextResponse: { json: (body, options) => ({ body, status: options.status }) } },
  '@/app/api/auth/[...nextauth]/authOptions': { authOptions: {} },
  '@/libs/mongodb': { __esModule: true, default: async () => {} },
  '@/libs/models/object': { __esModule: true, default: Household },
};
const objectRoutes = load('src/app/api/objects/[id]/route.ts', dependencies);
const objectCollectionRoutes = load('src/app/api/objects/route.ts', dependencies);
const memberRoutes = load('src/app/api/objects/[id]/members/[memberId]/route.ts', dependencies);
const { compareHouseholds } = load('src/app/pages/household/household.ts', {});

function reset() {
  userId = ownerId;
  calls = [];
  saves = 0;
  updateOptions = undefined;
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
  Household.findOneAndUpdate = async (filter, update, options) => {
    updateOptions = options;
    calls.push({ filter, update });
    return filter._id === householdId && filter.owner === ownerId ? household : null;
  };
  Household.findOneAndDelete = async (filter) => {
    calls.push(filter);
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

test('сортування враховує тільки числову частину номера до дефіса', () => {
  const accounts = [
    '0009-1', '0010-1', '0001-9', '0002-1', '0001-1', '10',
    '10000000000000000001-1', '10000000000000000000-1', 'старий запис',
  ];
  assert.deepEqual(accounts.map((account) => ({ account })).sort(compareHouseholds).map((item) => item.account), [
    '0001-9', '0001-1', '0002-1', '0009-1', '0010-1', '10',
    '10000000000000000000-1', '10000000000000000001-1', 'старий запис',
  ]);
});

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
  const response = await objectRoutes.PUT(request({ year: 2020 }), context);
  assert.equal(response.status, 200);
  assert.equal(response.body.data, household);
  assert.deepEqual(updateOptions, { runValidators: true, new: true });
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

test('адреса зберігається у моделі та може оновлюватись для власного господарства', async () => {
  reset();
  assert.equal(household.validateSync(), undefined);
  assert.equal(household.address, undefined);
  const address = { settlement: ' Луцьк ', street: ' Волі ', houseNumber: ' 12-А ' };
  household.set('address', address);
  assert.deepEqual(household.toObject().address, {
    settlement: 'Луцьк', street: 'Волі', houseNumber: '12-А',
  });
  const context = { params: { id: householdId } };
  assert.equal((await objectRoutes.PUT(request({ address }), context)).status, 200);
  assert.deepEqual(calls.at(-1), {
    filter: { _id: householdId, owner: ownerId },
    update: { $set: { address } },
  });
  userId = otherId;
  assert.equal((await objectRoutes.PUT(request({ address }), context)).status, 404);
});

test('нове господарство передає адресу в модель та прив’язується до поточного користувача', async () => {
  reset();
  Household.create = async (data) => {
    calls.push(data);
    return new Household(data);
  };
  const address = { settlement: 'Луцьк', street: 'Волі', houseNumber: '12-А' };
  const response = await objectCollectionRoutes.POST(new Request('http://localhost/api/objects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ owner: otherId, account: '2', year: 2000, totalArea: 40, ground: {}, address }),
  }));
  assert.equal(response.status, 201);
  assert.deepEqual(response.body.data.toObject().address, address);
  assert.equal(calls[0].owner, ownerId);
  const created = new Household(calls[0]);
  assert.equal(created.validateSync(), undefined);
  assert.deepEqual(created.toObject().address, address);
});

test('видалення господарства перевіряє авторизацію, ідентифікатор та власника', async () => {
  reset();
  const deleteRequest = (id) => ({ nextUrl: new URL(`http://localhost/api/objects?id=${id}`) });
  userId = null;
  assert.equal((await objectCollectionRoutes.DELETE(deleteRequest(householdId))).status, 401);
  userId = ownerId;
  assert.equal((await objectCollectionRoutes.DELETE(deleteRequest('invalid'))).status, 400);
  assert.equal(calls.length, 0);
  userId = otherId;
  assert.equal((await objectCollectionRoutes.DELETE(deleteRequest(householdId))).status, 404);
  userId = ownerId;
  assert.equal((await objectCollectionRoutes.DELETE(deleteRequest(new mongoose.Types.ObjectId().toString()))).status, 404);
  assert.equal((await objectCollectionRoutes.DELETE(deleteRequest(householdId))).status, 200);
  assert.deepEqual(calls.at(-1), { _id: householdId, owner: ownerId });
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
