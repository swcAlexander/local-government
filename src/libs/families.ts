import mongoose, { ClientSession } from 'mongoose';
import Family from '@/libs/models/family';
import Household from '@/libs/models/object';

export type PersonRef = { householdId: string; memberId: string };
export type FamilyChild = PersonRef & { parentIds: string[] };
export type FamilyInput = { parents: PersonRef[]; children: FamilyChild[] };
export type SavedFamily = FamilyInput & { _id: string; revision?: number };

type StoredRef = { householdId: mongoose.Types.ObjectId; memberId: mongoose.Types.ObjectId };
export function familyInputFromRecord(record: {
  parents: StoredRef[];
  children: (StoredRef & { parentIds: mongoose.Types.ObjectId[] })[];
}): FamilyInput {
  return {
    parents: record.parents.map((item) => ({
      householdId: String(item.householdId), memberId: String(item.memberId),
    })),
    children: record.children.map((item) => ({
      householdId: String(item.householdId), memberId: String(item.memberId), parentIds: item.parentIds.map(String),
    })),
  };
}

const validId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);

function personRef(value: unknown): PersonRef | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  if (!validId(item.householdId) || !validId(item.memberId)) return null;
  return { householdId: item.householdId.toLowerCase(), memberId: item.memberId.toLowerCase() };
}

export function parseFamily(value: unknown): FamilyInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (!Array.isArray(body.parents) || body.parents.length < 1 || body.parents.length > 2 ||
      !Array.isArray(body.children)) return null;

  const parents: PersonRef[] = [];
  for (const value of body.parents) {
    const ref = personRef(value);
    if (!ref || parents.some((parent) => parent.memberId === ref.memberId)) return null;
    parents.push(ref);
  }
  const children: FamilyChild[] = [];
  for (const value of body.children) {
    const ref = personRef(value);
    if (!ref || !value || typeof value !== 'object' || Array.isArray(value)) return null;
    const ids = (value as Record<string, unknown>).parentIds;
    if (!Array.isArray(ids) || !ids.length || ids.some((id) => !validId(id))) return null;
    const parentIds = ids.map((id: string) => id.toLowerCase());
    if (new Set(parentIds).size !== parentIds.length ||
        parentIds.some((id) => !parents.some((parent) => parent.memberId === id)) ||
        parents.some((parent) => parent.memberId === ref.memberId) ||
        children.some((child) => child.memberId === ref.memberId)) return null;
    children.push({ ...ref, parentIds });
  }
  return { parents, children };
}

export const familyKey = (parents: PersonRef[]) =>
  parents.map(({ householdId, memberId }) => `${householdId}:${memberId}`).sort().join('|');

export async function inTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    const result = await session.withTransaction(() => work(session));
    if (result === undefined) throw new Error('Транзакцію не завершено.');
    return result;
  } finally {
    await session.endSession();
  }
}

export async function isMemberLinked(owner: string, householdId: string, memberId: string, session: ClientSession) {
  return Boolean(await Family.exists({
    owner,
    $or: [
      { parents: { $elemMatch: { householdId, memberId } } },
      { children: { $elemMatch: { householdId, memberId } } },
    ],
  }).session(session));
}

export async function isHouseholdLinked(owner: string, householdId: string, session: ClientSession) {
  return Boolean(await Family.exists({
    owner, $or: [{ 'parents.householdId': householdId }, { 'children.householdId': householdId }],
  }).session(session));
}

export async function validateAndLockFamily(
  owner: string, input: FamilyInput, session: ClientSession, previous?: FamilyInput,
): Promise<boolean> {
  const refs = [...input.parents, ...input.children];
  const householdIds = Array.from(new Set(refs.map((ref) => ref.householdId)));
  const households = await Household.find({ owner, _id: { $in: householdIds } })
    .select('_id householdMembers._id').session(session).lean();
  const available = new Set<string>();
  for (const household of households) {
    for (const member of household.householdMembers ?? []) {
      if (member._id) available.add(`${household._id}:${member._id}`);
    }
  }
  if (refs.some((ref) => !available.has(`${ref.householdId}:${ref.memberId}`))) return false;

  const previousRefs = previous ? [...previous.parents, ...previous.children] : [];
  const lockIds = Array.from(new Set([...householdIds, ...previousRefs.map((ref) => String(ref.householdId))])).sort();
  for (const id of lockIds) {
    const result = await Household.updateOne({ _id: id, owner }, { $inc: { familyRevision: 1 } }, { session });
    if (result.matchedCount !== 1) throw new Error('Пов’язане господарство більше не існує.');
  }
  return true;
}
