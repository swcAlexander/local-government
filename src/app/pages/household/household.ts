import type { Address } from './AddressFields';
import type { Member } from './MembersPanel';

export type Ground = {
  residentialBuildingMaintenance: number;
  personalFarm: number;
  shareOfArableLand: number;
  shareOfHayfield: number;
  rentOfArableLand: number;
  rentOfHayfield: number;
  useingOfArableLand: number;
  useingOfHayfield: number;
};

export type Household = {
  _id: string;
  account: string;
  year: number;
  totalArea: number;
  livinSpace?: number | null;
  numberOfRooms?: number | null;
  empty?: boolean;
  address?: Partial<Address>;
  ground?: Partial<Ground>;
  householdMembers?: Member[];
};

export type HouseholdSearchScope = 'all' | 'account' | 'year' | 'address' | 'building' | 'land' | 'people';

const numberPart = (account: string): string | null => {
  const match = account.trim().match(/^(\d+)(?:-|$)/);
  return match ? match[1].replace(/^0+(?=\d)/, '') : null;
};

export const compareHouseholds = (a: Household, b: Household): number => {
  const first = numberPart(a.account);
  const second = numberPart(b.account);
  if (first === null) return second === null ? 0 : 1;
  if (second === null) return -1;
  return first.length - second.length || (first < second ? -1 : first > second ? 1 : 0);
};

export const normalizeHouseholdSearch = (value: string): string =>
  value.normalize('NFKC').toLocaleLowerCase('uk-UA')
    .replace(/[’ʼ`]/g, "'")
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[,;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const searchableDate = (value?: string | null): string => {
  const date = value?.slice(0, 10) ?? '';
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date} ${date.split('-').reverse().join('.')}` : date;
};

const memberSearchText = (member: Member): string => normalizeHouseholdSearch([
  member.surname, member.name, member.fatherName,
  searchableDate(member.birthday), searchableDate(member.dateOfRegistration), searchableDate(member.dateOfDischarge),
  member.isOwner ? 'власник' : '',
  !member.dateOfRegistration ? 'не зареєстровано' : '',
].filter(Boolean).join(' '));

export function searchHouseholds(
  households: Household[], query: string, scope: HouseholdSearchScope = 'all',
): { household: Household; matchedMembers: Member[] }[] {
  const normalized = normalizeHouseholdSearch(query);
  if (!normalized) return households.map((household) => ({ household, matchedMembers: [] }));
  const terms = normalized.split(' ');

  return households.flatMap((household) => {
    const groundValues = Object.values(household.ground ?? {}).flatMap((value) =>
      typeof value === 'number' && Number.isFinite(value) ? [String(value), value.toFixed(4)] : [],
    );
    const fields = {
      account: [household.account],
      year: [household.year],
      address: [household.address?.settlement, household.address?.street, household.address?.houseNumber],
      building: [household.totalArea, household.livinSpace, household.numberOfRooms, household.empty ? 'пустує' : ''],
      land: groundValues,
    };
    const values = scope === 'all' ? Object.values(fields).flat() : scope === 'people' ? [] : fields[scope];
    const householdText = normalizeHouseholdSearch(values.filter((value) => value != null).join(' '));
    const members = scope === 'all' || scope === 'people' ? household.householdMembers ?? [] : [];
    const matchedMembers = members.filter((member) => {
      const personText = memberSearchText(member);
      return terms.some((term) => personText.includes(term)) &&
        terms.every((term) => householdText.includes(term) || personText.includes(term));
    });
    if (!terms.every((term) => householdText.includes(term)) && matchedMembers.length === 0) return [];
    return [{ household, matchedMembers }];
  });
}
