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
