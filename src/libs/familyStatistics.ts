import { addressKey, ageOn, personStatus } from '@/libs/householdStatistics';
import type { Person, StatisticsHousehold } from '@/libs/householdStatistics';

type Id = string | { toString(): string };
type Ref = { householdId: Id; memberId: Id };
export type FamilyRecord = {
  _id: Id;
  parents: Ref[];
  children: (Ref & { parentIds: Id[] })[];
};
type PersonWithHousehold = { person: Person; household: StatisticsHousehold };
type ParentSummary = {
  name: string;
  account: string;
  address: string;
  registered: boolean;
  childrenCount: number;
};
export type FamilySummary = {
  id: string;
  parents: ParentSummary[];
  children: { name: string; birthday: string; account: string }[];
};
export type FamilyStatistics = {
  largeFamilies: FamilySummary[];
  oneRegisteredParent: FamilySummary[];
  invalidFamilies: number;
};

export function calculateFamilyStatistics(
  households: StatisticsHousehold[], families: FamilyRecord[],
  filters: { settlement: string; street: string }, today: string,
): FamilyStatistics {
  const people = new Map<string, PersonWithHousehold>();
  for (const household of households) {
    if (!household._id) continue;
    for (const person of household.householdMembers ?? []) {
      if (person?._id) people.set(`${household._id}:${person._id}`, { person, household });
    }
  }
  const resolve = (ref: Ref) => people.get(`${ref.householdId}:${ref.memberId}`);
  const settlement = addressKey(filters.settlement);
  const street = addressKey(filters.street);
  const largeFamilies: FamilySummary[] = [];
  const oneRegisteredParent: FamilySummary[] = [];
  let invalidFamilies = 0;

  for (const family of families) {
    const parents = family.parents.map((ref) => {
      const resolved = resolve(ref);
      const status = resolved && personStatus(resolved.person, today);
      return resolved && status ? { ...resolved, status, id: String(ref.memberId) } : null;
    });
    const children = family.children.map((ref) => {
      const resolved = resolve(ref);
      const status = resolved && personStatus(resolved.person, today);
      return resolved && status ? { ...resolved, status, parentIds: ref.parentIds.map(String) } : null;
    });
    if (!parents.length || parents.some((parent) => !parent) || children.some((child) => !child)) {
      invalidFamilies++;
      continue;
    }
    const validParents = parents.filter((parent): parent is NonNullable<typeof parent> => parent !== null);
    const validChildren = children.filter((child): child is NonNullable<typeof child> => child !== null);
    const registeredHere = validParents.filter((parent) =>
      parent.status.registered && (!settlement || addressKey(parent.household.address?.settlement) === settlement),
    );
    if (!registeredHere.some((parent) => !street || addressKey(parent.household.address?.street) === street)) continue;

    const minors = validChildren.filter((child) => ageOn(child.status.birthday, today) < 18);
    const summary: FamilySummary = {
      id: String(family._id),
      parents: validParents.map((parent) => ({
        name: parent.status.name,
        account: parent.household.account,
        address: [parent.household.address?.settlement, parent.household.address?.street, parent.household.address?.houseNumber]
          .filter(Boolean).join(', ') || 'Не вказано',
        registered: parent.status.registered,
        childrenCount: minors.filter((child) => child.parentIds.includes(parent.id)).length,
      })),
      children: minors.map((child) => ({
        name: child.status.name, birthday: child.status.birthday, account: child.household.account,
      })),
    };
    if (summary.parents.some((parent) => parent.childrenCount >= 3)) largeFamilies.push(summary);
    if (registeredHere.length === 1) oneRegisteredParent.push(summary);
  }
  const sort = (a: FamilySummary, b: FamilySummary) => a.parents[0].name.localeCompare(b.parents[0].name, 'uk');
  return { largeFamilies: largeFamilies.sort(sort), oneRegisteredParent: oneRegisteredParent.sort(sort), invalidFamilies };
}
