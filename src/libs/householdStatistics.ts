export const landKeys = [
  'residentialBuildingMaintenance', 'personalFarm', 'shareOfArableLand', 'shareOfHayfield',
  'rentOfArableLand', 'rentOfHayfield', 'useingOfArableLand', 'useingOfHayfield',
] as const;

type LandKey = typeof landKeys[number];
type Address = { settlement?: string; street?: string; houseNumber?: string };
export type Person = {
  _id?: { toString(): string } | string;
  name?: string;
  surname?: string;
  fatherName?: string;
  birthday?: Date | string;
  dateOfRegistration?: Date | string | null;
  dateOfDischarge?: Date | string | null;
};

export type StatisticsHousehold = {
  _id?: { toString(): string } | string;
  account: string;
  address?: Address | null;
  ground?: Partial<Record<LandKey, number | null>> | null;
  householdMembers?: (Person | null)[] | null;
};

export type StatisticsResult = {
  asOf: string;
  settlements: string[];
  streets: string[];
  householdCount: number;
  registeredCount: number;
  childrenCount: number;
  age80Plus: { name: string; birthday: string; account: string; address: Address }[];
  land: Record<LandKey, number> & { totalWithoutRent: number };
  missingSettlementCount: number;
  missingStreetCount: number;
  missingLandValues: number;
  invalidPeople: number;
};

export class StatisticsDataError extends Error {
  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

const label = (value?: string | null) => (value ?? '').trim().replace(/\s+/g, ' ');
export const addressKey = (value?: string | null) => label(value).toLocaleLowerCase('uk-UA');

export const dateOnly = (value?: Date | string | null): string | null => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

export const kyivToday = (now: Date): string => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
};

export const ageOn = (birthday: string, today: string): number => {
  const years = Number(today.slice(0, 4)) - Number(birthday.slice(0, 4));
  return years - (today.slice(5) < birthday.slice(5) ? 1 : 0);
};

export function personStatus(person: Person, today: string) {
  const birthday = dateOnly(person.birthday);
  const registration = dateOnly(person.dateOfRegistration);
  const discharge = dateOnly(person.dateOfDischarge);
  const name = [label(person.surname), label(person.name), label(person.fatherName)];
  if (!birthday || birthday > today || (person.dateOfRegistration && !registration) ||
      (registration && registration < birthday) || (person.dateOfDischarge && !discharge) ||
      (discharge && (!registration || discharge < registration)) || name.some((part) => !part)) {
    return null;
  }
  return {
    name: name.join(' '), birthday,
    registered: Boolean(registration && registration <= today && (!discharge || discharge > today)),
  };
}

const landUnits = (value: number, account: string): number => {
  const units = Math.round(value * 10000);
  if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(units) ||
      Math.abs(value * 10000 - units) > 0.000001) {
    throw new StatisticsDataError(`Некоректна площа землі в господарстві № ${account}. Перевірте, що значення невід’ємні та мають не більше 4 знаків після коми.`);
  }
  return units;
};

export function calculateStatistics(
  households: StatisticsHousehold[],
  filters: { settlement: string; street: string },
  today: string,
): StatisticsResult {
  const settlements = new Map<string, string>();
  const streets = new Map<string, string>();
  const settlementKey = addressKey(filters.settlement);
  const streetKey = addressKey(filters.street);

  for (const household of households) {
    const settlement = label(household.address?.settlement);
    const street = label(household.address?.street);
    if (settlement && !settlements.has(addressKey(settlement))) settlements.set(addressKey(settlement), settlement);
    if (street && (!settlementKey || addressKey(settlement) === settlementKey) && !streets.has(addressKey(street))) {
      streets.set(addressKey(street), street);
    }
  }

  const selected = households.filter((household) =>
    (!settlementKey || addressKey(household.address?.settlement) === settlementKey) &&
    (!streetKey || addressKey(household.address?.street) === streetKey),
  );
  const units = Object.fromEntries(landKeys.map((name) => [name, 0])) as Record<LandKey, number>;
  const age80Plus: StatisticsResult['age80Plus'] = [];
  let registeredCount = 0;
  let childrenCount = 0;
  const missingSettlementCount = households.filter((item) => !label(item.address?.settlement)).length;
  const missingStreetCount = households.filter((item) =>
    (!settlementKey || addressKey(item.address?.settlement) === settlementKey) && !label(item.address?.street),
  ).length;
  let missingLandValues = 0;
  let invalidPeople = 0;

  for (const household of selected) {
    for (const name of landKeys) {
      const value = household.ground?.[name];
      if (value == null) {
        missingLandValues++;
        continue;
      }
      if (typeof value !== 'number') throw new StatisticsDataError(`Некоректна площа землі в господарстві № ${household.account}.`);
      units[name] += landUnits(value, household.account);
      if (!Number.isSafeInteger(units[name])) throw new StatisticsDataError('Сума площ землі перевищує допустиму точність.');
    }

    for (const person of household.householdMembers ?? []) {
      if (!person) {
        invalidPeople++;
        continue;
      }
      const status = personStatus(person, today);
      if (!status) {
        invalidPeople++;
        continue;
      }
      if (!status.registered) continue;
      registeredCount++;
      const age = ageOn(status.birthday, today);
      if (age < 18) childrenCount++;
      if (age >= 80) {
        age80Plus.push({
          name: status.name,
          birthday: status.birthday,
          account: household.account,
          address: {
            settlement: label(household.address?.settlement),
            street: label(household.address?.street),
            houseNumber: label(household.address?.houseNumber),
          },
        });
      }
    }
  }

  const totalUnits = landKeys.filter((name) => name !== 'rentOfArableLand' && name !== 'rentOfHayfield')
    .reduce((sum, name) => sum + units[name], 0);
  if (!Number.isSafeInteger(totalUnits)) throw new StatisticsDataError('Сума площ землі перевищує допустиму точність.');
  const land = Object.fromEntries(landKeys.map((name) => [name, units[name] / 10000])) as Record<LandKey, number>;
  age80Plus.sort((a, b) => a.name.localeCompare(b.name, 'uk') || a.account.localeCompare(b.account, 'uk'));
  const sorted = (values: Iterable<string>) => Array.from(values).sort((a, b) => a.localeCompare(b, 'uk'));

  return {
    asOf: today, settlements: sorted(settlements.values()), streets: sorted(streets.values()),
    householdCount: selected.length, registeredCount, childrenCount, age80Plus,
    land: { ...land, totalWithoutRent: totalUnits / 10000 },
    missingSettlementCount, missingStreetCount, missingLandValues, invalidPeople,
  };
}
