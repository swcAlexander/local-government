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
const Family = load('src/libs/models/family.ts', {}).default;
const realFamilyHelpers = load('src/libs/families.ts', {
  '@/libs/models/family': { __esModule: true, default: Family },
  '@/libs/models/object': { __esModule: true, default: Household },
});
let linkedMember = false;
let linkedHousehold = false;
const familyHelpers = {
  ...realFamilyHelpers,
  inTransaction: async (work) => work({}),
  isMemberLinked: async () => linkedMember,
  isHouseholdLinked: async () => linkedHousehold,
};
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
  '@/libs/models/family': { __esModule: true, default: Family },
  '@/libs/families': familyHelpers,
};
const objectRoutes = load('src/app/api/objects/[id]/route.ts', dependencies);
const objectCollectionRoutes = load('src/app/api/objects/route.ts', dependencies);
const memberRoutes = load('src/app/api/objects/[id]/members/[memberId]/route.ts', dependencies);
const memberCollectionRoutes = load('src/app/api/objects/[id]/members/route.ts', dependencies);
const familyRoutes = load('src/app/api/families/route.ts', dependencies);
const familyItemRoutes = load('src/app/api/families/[id]/route.ts', dependencies);
const relationshipRoutes = load('src/app/api/families/relationships/route.ts', dependencies);
const { compareHouseholds, searchHouseholds } = load('src/app/pages/household/household.ts', {});
const { relationshipLines } = load('src/app/pages/household/relationshipLines.ts', {});
const statistics = load('src/libs/householdStatistics.ts', {});
const familyStatistics = load('src/libs/familyStatistics.ts', { '@/libs/householdStatistics': statistics });
const statisticsRoute = load('src/app/api/objects/statistics/route.ts', {
  ...dependencies,
  '@/libs/householdStatistics': statistics,
  '@/libs/familyStatistics': familyStatistics,
});

function reset() {
  userId = ownerId;
  calls = [];
  saves = 0;
  updateOptions = undefined;
  linkedMember = false;
  linkedHousehold = false;
  Family.find = () => ({ lean: async () => [] });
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
  Household.findOne = (filter) => {
    calls.push(filter);
    const result = filter._id === householdId && filter.owner === ownerId ? household : null;
    const query = Promise.resolve(result);
    query.session = async () => result;
    return query;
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

test('лінії зв’язків огинають картки та потовщують спільний маршрут дитини', () => {
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width });
  const board = rect(0, 0, 440, 500);
  const list = rect(20, 0, 400, 500);
  const child = rect(20, 300, 180, 120);
  const lines = relationshipLines([
    { key: 'mother', childKey: 'child', child, parent: rect(20, 0, 180, 120) },
    { key: 'father', childKey: 'child', child, parent: rect(240, 0, 180, 120) },
  ], list, board);
  assert.match(lines[0].path, /^M 200 340 H .* Q .* V .* Q .* H 200$/);
  assert.match(lines[1].path, /^M 200 340 H .* Q .* V .* Q .* H 240$/);
  assert.ok(lines.some((line) => line.key === 'child:shared-start' && line.width > lines[0].width));
  assert.ok(lines.some((line) => line.key.startsWith('child:shared-') && line.path.includes(' V ') && line.width > lines[0].width));
});

test('на вузькому екрані лінії обходять картки і мають окремі маршрути для дітей', () => {
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width });
  const board = rect(0, 0, 280, 600);
  const list = rect(20, 0, 240, 600);
  const parent = rect(20, 0, 240, 120);
  const lines = relationshipLines([
    { key: 'first', childKey: 'first', child: rect(20, 200, 240, 120), parent },
    { key: 'second', childKey: 'second', child: rect(20, 400, 240, 120), parent },
  ], list, board);
  assert.match(lines[0].path, /^M 260 240 H .* Q 270 240 270 .* H 260$/);
  assert.match(lines[1].path, /^M 260 440 H .* Q 274 440 274 .* H 260$/);
  assert.equal(lines.length, 2);
});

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

test('пошук знаходить господарства за номером, роком, адресою та площею землі', () => {
  const households = [{
    _id: '1', account: '0001-1', year: 1985, totalArea: 45,
    address: { settlement: 'Луцьк', street: 'Волі', houseNumber: '12-А' },
    ground: { personalFarm: 2.63 }, householdMembers: [],
  }, {
    _id: '2', account: '0002-1', year: 2004, totalArea: 90,
    address: { settlement: 'Луцьк', street: 'Садова', houseNumber: '6' },
  }];
  const accounts = (query) => searchHouseholds(households, query).map((result) => result.household.account);
  assert.deepEqual(accounts('0001-1'), ['0001-1']);
  assert.deepEqual(accounts('1985'), ['0001-1']);
  assert.deepEqual(accounts('ЛУЦЬК   вОлІ'), ['0001-1']);
  assert.deepEqual(accounts('садова, 6'), ['0002-1']);
  assert.deepEqual(accounts('2,6300'), ['0001-1']);
  assert.deepEqual(accounts('невідомо'), []);
  assert.deepEqual(accounts('  '), ['0001-1', '0002-1']);
});

test('пошук показує потрібних людей і не поєднує ПІБ різних мешканців', () => {
  const member = (surname, name, birthday) => ({
    surname, name, fatherName: 'Іванович', birthday, dateOfRegistration: '2000-01-01',
  });
  const households = [{
    _id: '1', account: '0001-1', year: 1975, totalArea: 45,
    address: { settlement: 'Луцьк', street: 'Волі' },
    householdMembers: [
      member('Коваль', 'Іван', '1990-02-09T00:00:00.000Z'),
      member('Петренко', 'Марія', '1995-05-04'),
    ],
  }, {
    _id: '2', account: '0002-1', year: 2004, totalArea: 90,
    address: { settlement: 'Луцьк', street: 'Садова' },
    householdMembers: [member('Коваль', 'Іван', '1975-04-01')],
  }];
  const matches = searchHouseholds(households, '  коваль   ІВАН  ');
  assert.deepEqual(matches.map((result) => result.household.account), ['0001-1', '0002-1']);
  assert.deepEqual(matches.map((result) => result.matchedMembers.map((person) => person.name)), [['Іван'], ['Іван']]);
  assert.deepEqual(searchHouseholds(households, 'Коваль Марія'), []);
  assert.deepEqual(searchHouseholds(households, 'Волі Коваль').map((result) => result.household.account), ['0001-1']);
  assert.deepEqual(searchHouseholds(households, '09.02.1990')[0].matchedMembers.map((person) => person.surname), ['Коваль']);
  assert.deepEqual(searchHouseholds(households, 'садова')[0].matchedMembers, []);
  assert.deepEqual(searchHouseholds(households, '1975').map((result) => result.household.account), ['0001-1', '0002-1']);
  assert.deepEqual(searchHouseholds(households, '1975', 'year').map((result) => result.household.account), ['0001-1']);
  assert.deepEqual(searchHouseholds(households, '1975', 'people').map((result) => result.household.account), ['0002-1']);
  assert.deepEqual(searchHouseholds(households, 'Волі Коваль', 'people'), []);
});

test('статистика враховує дати, фільтри та точну суму землі без оренди', () => {
  const person = (surname, birthday, dateOfRegistration, dateOfDischarge) => ({
    surname, name: 'Іван', fatherName: 'Іванович', birthday, dateOfRegistration, dateOfDischarge,
  });
  const ground = {
    residentialBuildingMaintenance: 0.1001, personalFarm: 0.2002,
    shareOfArableLand: 0.3003, shareOfHayfield: 0.4004,
    rentOfArableLand: 10.1, rentOfHayfield: 20.2,
    useingOfArableLand: 0.5005, useingOfHayfield: 0.6006,
  };
  const households = [{
    account: '1', address: { settlement: ' Луцьк ', street: 'Волі', houseNumber: '1' }, ground,
    householdMembers: [
      person('Рівно80', '1946-10-15', '2000-01-01'),
      person('Ще79', '1946-10-16', '2000-01-01'),
      person('Знятий', '1940-01-01', '2000-01-01', '2026-10-15'),
      person('БудеЗнятий', '1940-01-01', '2000-01-01', '2026-10-16'),
      person('Рівно18', '2008-10-15', '2008-10-15'),
      person('Ще17', '2008-10-16', '2008-10-16'),
      person('ЗнятаДитина', '2010-01-01', '2011-01-01', '2026-10-15'),
      person('МайбутняРеєстрація', '1940-01-01', '2026-10-16'),
      person('Некоректний', 'not-a-date', '2000-01-01'),
    ],
  }, {
    account: '2', address: { settlement: 'ЛУЦЬК', street: '  ВОЛІ  ', houseNumber: '2' },
    ground: { ...ground, residentialBuildingMaintenance: 0.0001 },
  }, {
    account: '3', address: { settlement: 'Львів', street: 'Інша' }, ground,
  }, { account: '4', ground: {} }];
  const result = statistics.calculateStatistics(households, { settlement: 'луцьк', street: 'волі' }, '2026-10-15');
  assert.equal(result.householdCount, 2);
  assert.equal(result.registeredCount, 5);
  assert.equal(result.childrenCount, 1);
  assert.deepEqual(result.age80Plus.map((item) => item.name), ['БудеЗнятий Іван Іванович', 'Рівно80 Іван Іванович']);
  assert.equal(result.invalidPeople, 1);
  assert.equal(result.missingSettlementCount, 1);
  assert.equal(result.missingStreetCount, 0);
  assert.equal(result.land.residentialBuildingMaintenance, 0.1002);
  assert.equal(result.land.rentOfArableLand, 20.2);
  assert.equal(result.land.totalWithoutRent, 4.1042);
  assert.deepEqual(result.settlements, ['Луцьк', 'Львів']);
  assert.deepEqual(result.streets, ['Волі']);
  const all = statistics.calculateStatistics(households, { settlement: '', street: '' }, '2026-10-15');
  assert.equal(all.householdCount, 4);
  assert.equal(all.missingSettlementCount, 1);
  assert.equal(all.missingStreetCount, 1);
  assert.equal(all.missingLandValues, 8);
});

test('статистика використовує київську дату і повідомляє про некоректну площу', () => {
  assert.equal(statistics.kyivToday(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
  assert.throws(
    () => statistics.calculateStatistics([{ account: '1', ground: { personalFarm: 0.00001 } }], { settlement: '', street: '' }, '2026-10-15'),
    statistics.StatisticsDataError,
  );
  assert.throws(
    () => statistics.calculateStatistics([{ account: '1', ground: { personalFarm: -1 } }], { settlement: '', street: '' }, '2026-10-15'),
    statistics.StatisticsDataError,
  );
});

test('людина без реєстрації може бути записана, але не входить до статистики зареєстрованих', async () => {
  reset();
  const member = {
    surname: 'Дитина', name: 'Ірина', fatherName: 'Іванівна',
    birthday: '2010-01-01', dateOfRegistration: '', dateOfDischarge: '', isOwner: false,
  };
  const created = await memberCollectionRoutes.POST(request(member), { params: { id: householdId } });
  assert.equal(created.status, 201);
  const memberId = household.householdMembers.at(-1)._id.toString();
  assert.equal(household.validateSync(), undefined);
  const report = statistics.calculateStatistics([household.toObject()], { settlement: '', street: '' }, '2026-10-15');
  assert.equal(report.invalidPeople, 0);
  assert.equal(report.childrenCount, 0);
  const edited = await memberRoutes.PUT(request({ ...member, dateOfRegistration: null }), { params: { id: householdId, memberId } });
  assert.equal(edited.status, 200);
  assert.equal(household.householdMembers.at(-1).dateOfRegistration, null);
  assert.equal((await memberRoutes.PUT(request({ ...member, dateOfDischarge: '2020-01-01' }), { params: { id: householdId, memberId } })).status, 400);
});

test('перевірка зв’язків відхиляє дублікати, підміну батьків і дитину без батьків', () => {
  const id = () => new mongoose.Types.ObjectId().toString();
  const household = id();
  const p1 = { householdId: household, memberId: id() };
  const p2 = { householdId: id(), memberId: id() };
  const child = { householdId: id(), memberId: id(), parentIds: [p1.memberId] };
  assert.deepEqual(realFamilyHelpers.parseFamily({ parents: [p1, p2], children: [child] }), { parents: [p1, p2], children: [child] });
  assert.equal(realFamilyHelpers.parseFamily({ parents: [p1, p1], children: [] }), null);
  assert.equal(realFamilyHelpers.parseFamily({ parents: [p1], children: [{ ...child, parentIds: [] }] }), null);
  assert.equal(realFamilyHelpers.parseFamily({ parents: [p1], children: [{ ...child, parentIds: [p2.memberId] }] }), null);
  assert.equal(realFamilyHelpers.parseFamily({ parents: [p1], children: [child, child] }), null);
  assert.equal(realFamilyHelpers.parseFamily({ parents: [p1], children: [{ ...child, memberId: p1.memberId }] }), null);
  assert.equal(realFamilyHelpers.familyKey([p1, p2]), realFamilyHelpers.familyKey([p2, p1]));
});

test('багатодітність визначається за дітьми кожного з батьків у сім’ї незалежно від реєстрації дітей', () => {
  const person = (id, birthday, registration, discharge) => ({
    _id: id, surname: id, name: 'Ім’я', fatherName: 'По батькові',
    birthday, dateOfRegistration: registration, dateOfDischarge: discharge,
  });
  const households = [{
    _id: 'h1', account: '1', address: { settlement: 'Луцьк', street: 'Волі' },
    householdMembers: [
      person('p1', '1980-01-01', '2000-01-01'),
      person('c1', '2010-01-01', null),
      person('c2', '2011-01-01', '2011-01-01', '2020-01-01'),
    ],
  }, {
    _id: 'h2', account: '2', address: { settlement: 'Львів', street: 'Інша' },
    householdMembers: [
      person('p2', '1980-01-01', '2000-01-01', '2026-10-15'),
      person('c3', '2008-10-16', null),
      person('c4', '2008-10-15', null),
    ],
  }];
  const parent1 = { householdId: 'h1', memberId: 'p1' };
  const parent2 = { householdId: 'h2', memberId: 'p2' };
  const family = {
    _id: 'f1', parents: [parent1, parent2],
    children: [
      { householdId: 'h1', memberId: 'c1', parentIds: ['p1'] },
      { householdId: 'h1', memberId: 'c2', parentIds: ['p1'] },
      { householdId: 'h2', memberId: 'c3', parentIds: ['p2'] },
      { householdId: 'h2', memberId: 'c4', parentIds: ['p1', 'p2'] },
    ],
  };
  const calculate = (filter) => familyStatistics.calculateFamilyStatistics(households, [family], filter, '2026-10-15');
  const lutsk = { settlement: 'ЛУЦЬК', street: 'Волі' };
  assert.equal(calculate(lutsk).largeFamilies.length, 0);
  family.children[2].parentIds.push('p1');
  const report = calculate(lutsk);
  assert.equal(report.largeFamilies.length, 1);
  assert.equal(report.largeFamilies[0].parents[0].childrenCount, 3);
  assert.equal(report.largeFamilies[0].parents[1].childrenCount, 1);
  assert.equal(report.largeFamilies[0].children.length, 3);
  assert.equal(report.oneRegisteredParent.length, 1);
  assert.equal(calculate({ settlement: 'Львів', street: '' }).largeFamilies.length, 0);
  assert.equal(calculate({ settlement: 'Луцьк', street: 'Інша' }).largeFamilies.length, 0);
  households[0].householdMembers[0].dateOfDischarge = '2026-10-15';
  assert.equal(calculate(lutsk).largeFamilies.length, 0);
  households[1].householdMembers[0].dateOfDischarge = null;
  const lviv = calculate({ settlement: 'Львів', street: '' });
  assert.equal(lviv.largeFamilies.length, 1);
  assert.equal(lviv.largeFamilies[0].parents[0].registered, false);
  assert.equal(lviv.largeFamilies[0].parents[0].childrenCount, 3);
  assert.equal(lviv.largeFamilies[0].parents[1].registered, true);
});

test('діти одного з батьків не сумуються між різними сім’ями', () => {
  const makePerson = (id, birthday, registration) => ({
    _id: id, surname: id, name: 'Ім’я', fatherName: 'По батькові', birthday, dateOfRegistration: registration,
  });
  const household = { _id: 'h', account: '1', householdMembers: [
    makePerson('p', '1980-01-01', '2000-01-01'),
    makePerson('q', '1980-01-01', '2000-01-01'),
    ...['a', 'b', 'c', 'd'].map((id) => makePerson(id, '2010-01-01', null)),
  ] };
  const parent = { householdId: 'h', memberId: 'p' };
  const children = (ids) => ids.map((memberId) => ({ householdId: 'h', memberId, parentIds: ['p'] }));
  const families = [
    { _id: 'f1', parents: [parent], children: children(['a', 'b']) },
    { _id: 'f2', parents: [parent, { householdId: 'h', memberId: 'q' }], children: children(['c', 'd']) },
  ];
  assert.equal(familyStatistics.calculateFamilyStatistics([household], families, { settlement: '', street: '' }, '2026-10-15').largeFamilies.length, 0);
});

test('сім’я з одним записаним з батьків враховується, а відсутні пов’язані записи показують помилку даних', () => {
  const parent = { _id: 'p', surname: 'Батько', name: 'Іван', fatherName: 'Іванович', birthday: '1980-01-01', dateOfRegistration: '2000-01-01' };
  const household = { _id: 'h', account: '1', address: { settlement: 'Луцьк' }, householdMembers: [parent] };
  const one = { _id: '1', parents: [{ householdId: 'h', memberId: 'p' }], children: [] };
  const missing = { _id: '2', parents: [{ householdId: 'h', memberId: 'absent' }], children: [] };
  const result = familyStatistics.calculateFamilyStatistics([household], [one, missing], { settlement: 'Луцьк', street: '' }, '2026-10-15');
  assert.equal(result.oneRegisteredParent.length, 1);
  assert.equal(result.invalidFamilies, 1);
});

test('пов’язані люди та господарства не видаляються, заміна людей через господарство заборонена', async () => {
  reset();
  linkedMember = true;
  const memberId = household.householdMembers[0]._id.toString();
  const memberResult = await memberRoutes.DELETE(null, { params: { id: householdId, memberId } });
  assert.equal(memberResult.status, 409);
  assert.equal(saves, 0);
  linkedHousehold = true;
  const householdResult = await objectCollectionRoutes.DELETE({ nextUrl: new URL(`http://localhost/api/objects?id=${householdId}`) });
  assert.equal(householdResult.status, 409);
  assert.equal((await objectRoutes.PUT(request({ householdMembers: [] }), { params: { id: householdId } })).status, 400);
});

test('перевірка посилань сім’ї шукає лише власні записи і блокує всі залучені господарства', async () => {
  const first = new mongoose.Types.ObjectId().toString();
  const second = new mongoose.Types.ObjectId().toString();
  const absent = new mongoose.Types.ObjectId().toString();
  const p = new mongoose.Types.ObjectId().toString();
  const c = new mongoose.Types.ObjectId().toString();
  const input = {
    parents: [{ householdId: first, memberId: p }],
    children: [{ householdId: second, memberId: c, parentIds: [p] }],
  };
  const filters = [];
  Household.find = (filter) => {
    filters.push(filter);
    return { select: () => ({ session: () => ({ lean: async () => [
      { _id: first, householdMembers: [{ _id: p }] },
      { _id: second, householdMembers: [{ _id: c }] },
    ] }) }) };
  };
  const locks = [];
  Household.updateOne = async (filter, update) => { locks.push({ filter, update }); return { matchedCount: 1 }; };
  assert.equal(await realFamilyHelpers.validateAndLockFamily(ownerId, input, {}), true);
  assert.equal(filters[0].owner, ownerId);
  assert.deepEqual(locks.map((entry) => entry.filter._id).sort(), [first, second].sort());
  assert.ok(locks.every((entry) => entry.filter.owner === ownerId && entry.update.$inc.familyRevision === 1));
  locks.length = 0;
  assert.equal(await realFamilyHelpers.validateAndLockFamily(ownerId, {
    ...input, children: [{ ...input.children[0], householdId: absent }],
  }, {}), false);
  assert.equal(locks.length, 0);
});

test('перевірка блокування враховує і батьків, і дітей лише поточного користувача', async () => {
  const filters = [];
  Family.exists = (filter) => {
    filters.push(filter);
    return { session: async () => ({ _id: 'linked' }) };
  };
  assert.equal(await realFamilyHelpers.isMemberLinked(ownerId, householdId, otherId, {}), true);
  assert.deepEqual(filters[0], {
    owner: ownerId,
    $or: [
      { parents: { $elemMatch: { householdId, memberId: otherId } } },
      { children: { $elemMatch: { householdId, memberId: otherId } } },
    ],
  });
  assert.equal(await realFamilyHelpers.isHouseholdLinked(ownerId, householdId, {}), true);
  assert.deepEqual(filters[1], {
    owner: ownerId, $or: [{ 'parents.householdId': householdId }, { 'children.householdId': householdId }],
  });
});

test('маршрути сімей захищають власника, перевіряють склад і зберігають лише власні зв’язки', async () => {
  reset();
  const familyId = new mongoose.Types.ObjectId().toString();
  const p = household.householdMembers[0]._id.toString();
  const input = { parents: [{ householdId, memberId: p }], children: [] };
  const saved = new Family({ ...input, owner: ownerId, familyKey: realFamilyHelpers.familyKey(input.parents) });
  let duplicate = false;
  let available = true;
  let filterSeen;
  let savedData;
  const previousLock = familyHelpers.validateAndLockFamily;
  familyHelpers.validateAndLockFamily = async (owner, data) => {
    assert.equal(owner, ownerId);
    assert.deepEqual(data, input);
    return available;
  };
  try {
    Family.exists = (filter) => {
      filterSeen = filter;
      const query = Promise.resolve(filter._id === familyId && filter.owner === ownerId);
      query.session = async () => duplicate;
      return query;
    };
    Family.create = async (records) => { savedData = records[0]; return [saved]; };
    Family.find = (filter) => {
      filterSeen = filter;
      return { sort: () => ({ lean: async () => [] }) };
    };
    Family.findOne = (filter) => ({
      session: async () => {
        filterSeen = filter;
        return filter.owner === ownerId && filter._id === familyId ? saved : null;
      },
    });
    Family.findOneAndDelete = async (filter) => {
      filterSeen = filter;
      const versionMatches = filter.revision === saved.revision || (filter.$or && saved.revision === 0);
      return filter.owner === ownerId && filter._id === familyId && versionMatches ? saved : null;
    };
    saved.save = async () => saved;
    userId = null;
    assert.equal((await familyRoutes.GET()).status, 401);
    assert.equal((await familyRoutes.POST(request(input))).status, 401);
    assert.equal((await familyItemRoutes.DELETE(null, { params: { id: familyId } })).status, 401);
    userId = ownerId;
    assert.equal((await familyRoutes.GET()).status, 200);
    assert.deepEqual(filterSeen, { owner: ownerId });
    assert.equal((await familyRoutes.POST(request({ parents: [], children: [] }))).status, 400);
    duplicate = true;
    assert.equal((await familyRoutes.POST(request(input))).status, 409);
    duplicate = false;
    available = false;
    assert.equal((await familyRoutes.POST(request(input))).status, 409);
    available = true;
    assert.equal((await familyRoutes.POST(request(input))).status, 201);
    assert.equal(savedData.owner, ownerId);
    assert.equal(savedData.familyKey, realFamilyHelpers.familyKey(input.parents));
    assert.equal((await familyItemRoutes.PUT(request({ ...input, revision: 1 }), { params: { id: familyId } })).status, 409);
    assert.equal((await familyItemRoutes.PUT(request({ ...input, revision: 0 }), { params: { id: familyId } })).status, 200);
    assert.equal(saved.revision, 1);
    assert.equal((await familyItemRoutes.PUT(request({ ...input, revision: 0 }), { params: { id: familyId } })).status, 409);
    const deleteRequest = (revision) => new Request(`http://localhost?revision=${revision}`, { method: 'DELETE' });
    assert.equal((await familyItemRoutes.DELETE(deleteRequest(0), { params: { id: familyId } })).status, 409);
    assert.equal((await familyItemRoutes.DELETE(deleteRequest(1), { params: { id: familyId } })).status, 200);
    assert.deepEqual(filterSeen, { _id: familyId, owner: ownerId, revision: 1 });
    userId = otherId;
    assert.equal((await familyItemRoutes.DELETE(deleteRequest(1), { params: { id: familyId } })).status, 404);
  } finally {
    familyHelpers.validateAndLockFamily = previousLock;
  }
});

test('зв’язок зберігається атомарно у вибраній сім’ї без втрати інших дітей', async () => {
  reset();
  const familyId = new mongoose.Types.ObjectId().toString();
  const parentId = new mongoose.Types.ObjectId().toString();
  const secondParentId = new mongoose.Types.ObjectId().toString();
  const firstChildId = new mongoose.Types.ObjectId().toString();
  const secondChildId = new mongoose.Types.ObjectId().toString();
  const otherHousehold = new mongoose.Types.ObjectId().toString();
  const ref = (memberId, house = householdId) => ({ householdId: house, memberId });
  const parent = ref(parentId);
  const child = ref(firstChildId, otherHousehold);
  const secondParent = ref(secondParentId);
  const family = new Family({
    _id: familyId, owner: ownerId, familyKey: realFamilyHelpers.familyKey([parent]),
    parents: [parent], children: [{ ...child, parentIds: [parentId] }],
  });
  let familySaves = 0;
  family.save = async () => { familySaves++; return family; };
  Family.findOne = (filter) => ({ session: async () => filter.owner === ownerId && filter._id === familyId ? family : null });
  Family.exists = () => ({ session: async () => false });
  const previousLock = familyHelpers.validateAndLockFamily;
  familyHelpers.validateAndLockFamily = async (owner, input) => {
    assert.equal(owner, ownerId);
    assert.ok(input.children.some((item) => item.memberId === firstChildId));
    return true;
  };
  try {
    userId = null;
    assert.equal((await relationshipRoutes.POST(request({ parent, child, familyId }))).status, 401);
    userId = ownerId;
    assert.equal((await relationshipRoutes.POST(request({ parent, child: parent, familyId }))).status, 400);
    assert.equal((await relationshipRoutes.POST(request({ parent, child, familyId }))).status, 200);
    assert.equal(familySaves, 0);
    assert.equal((await relationshipRoutes.POST(request({ parent: secondParent, child, familyId }))).status, 200);
    assert.equal(familySaves, 1);
    assert.equal(family.revision, 1);
    assert.deepEqual(family.children[0].parentIds.map(String), [parentId, secondParentId]);
    assert.equal((await relationshipRoutes.POST(request({ parent, child: ref(secondChildId), familyId }))).status, 200);
    assert.equal(familySaves, 2);
    assert.equal(family.children.length, 2);
    assert.deepEqual(family.children[0].parentIds.map(String), [parentId, secondParentId]);
    userId = otherId;
    assert.equal((await relationshipRoutes.POST(request({ parent, child, familyId }))).status, 404);
  } finally {
    familyHelpers.validateAndLockFamily = previousLock;
  }
});

test('створення зв’язку перевіряє дублікати й належність вибраних людей', async () => {
  reset();
  const parent = { householdId, memberId: new mongoose.Types.ObjectId().toString() };
  const child = { householdId, memberId: new mongoose.Types.ObjectId().toString() };
  let duplicate = true;
  let available = true;
  let created;
  Family.exists = () => ({ session: async () => duplicate });
  Family.create = async (records) => { created = records[0]; return [new Family(created)]; };
  const previousLock = familyHelpers.validateAndLockFamily;
  familyHelpers.validateAndLockFamily = async () => available;
  try {
    assert.equal((await relationshipRoutes.POST(request({ parent, child, familyId: null }))).status, 409);
    duplicate = false;
    available = false;
    assert.equal((await relationshipRoutes.POST(request({ parent, child, familyId: null }))).status, 409);
    available = true;
    assert.equal((await relationshipRoutes.POST(request({ parent, child, familyId: null }))).status, 201);
    assert.equal(created.owner, ownerId);
    assert.deepEqual(created.children[0].parentIds, [parent.memberId]);
  } finally {
    familyHelpers.validateAndLockFamily = previousLock;
  }
});

test('маршрут статистики вимагає авторизацію та запитує лише власні господарства', async () => {
  reset();
  Household.find = (filter) => {
    calls.push(filter);
    return { select: () => ({ lean: async () => filter.owner === ownerId ? [household.toObject()] : [] }) };
  };
  const req = new Request('http://localhost/api/objects/statistics');
  userId = null;
  assert.equal((await statisticsRoute.GET(req)).status, 401);
  assert.equal(calls.length, 0);
  userId = ownerId;
  const result = await statisticsRoute.GET(req);
  assert.equal(result.status, 200);
  assert.equal(result.body.data.householdCount, 1);
  assert.deepEqual(calls.at(-1), { owner: ownerId });
  household.ground.personalFarm = 0.00001;
  const invalid = await statisticsRoute.GET(req);
  assert.equal(invalid.status, 422);
  assert.match(invalid.body.error, /Некоректна площа землі/);
  userId = otherId;
  assert.equal((await statisticsRoute.GET(req)).body.data.householdCount, 0);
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
