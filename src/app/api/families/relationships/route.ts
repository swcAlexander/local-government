import { getServerSession } from 'next-auth';
import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import connectMongoDB from '@/libs/mongodb';
import Family from '@/libs/models/family';
import { familyInputFromRecord, familyKey, inTransaction, parseFamily, validateAndLockFamily } from '@/libs/families';

const headers = { 'Cache-Control': 'private, no-store' };

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Увійдіть до облікового запису.' }, { status: 401, headers });
  let body: unknown;
  try {
    body = await req.json();
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'Некоректний запит.' }, { status: 400, headers });
    throw error;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      !('parent' in body) || !('child' in body) || !('familyId' in body)) {
    return NextResponse.json({ error: 'Перевірте дані зв’язку.' }, { status: 400, headers });
  }
  const parent = body.parent;
  const child = body.child;
  const childId = child && typeof child === 'object' && 'memberId' in child ? child.memberId : undefined;
  const parentId = parent && typeof parent === 'object' && 'memberId' in parent ? parent.memberId : undefined;
  const singleFamily = parseFamily({
    parents: [parent], children: [{ ...(child && typeof child === 'object' ? child : {}), parentIds: [parentId] }],
  });
  if (!singleFamily || typeof childId !== 'string' ||
      (body.familyId !== null && (typeof body.familyId !== 'string' || !mongoose.isValidObjectId(body.familyId)))) {
    return NextResponse.json({ error: 'Перевірте дані зв’язку.' }, { status: 400, headers });
  }
  const [parentRef] = singleFamily.parents;
  const [childRef] = singleFamily.children;
  const owner = session.user.id;
  await connectMongoDB();

  return inTransaction(async (dbSession) => {
    if (body.familyId === null) {
      const key = familyKey(singleFamily.parents);
      if (await Family.exists({ owner, familyKey: key }).session(dbSession)) {
        return NextResponse.json({ error: 'Сім’я з цим батьком або матір’ю вже існує. Оновіть список і виберіть її.' }, { status: 409, headers });
      }
      if (!await validateAndLockFamily(owner, singleFamily, dbSession)) {
        return NextResponse.json({ error: 'Одну з людей не знайдено. Оновіть сторінку.' }, { status: 409, headers });
      }
      const [data] = await Family.create([{ ...singleFamily, owner, familyKey: key }], { session: dbSession });
      return NextResponse.json({ data }, { status: 201, headers });
    }

    const family = await Family.findOne({ _id: body.familyId, owner }).session(dbSession);
    if (!family) return NextResponse.json({ error: 'Сім’ю не знайдено. Оновіть список.' }, { status: 404, headers });
    const previous = familyInputFromRecord(family);
    if (!Number.isSafeInteger(family.revision ?? 0) || (family.revision ?? 0) >= Number.MAX_SAFE_INTEGER) {
      return NextResponse.json({ error: 'Некоректна версія сім’ї. Зверніться до адміністратора.' }, { status: 409, headers });
    }
    const matches = (ref: { householdId: string; memberId: string }, other: { householdId: string; memberId: string }) =>
      ref.householdId === other.householdId && ref.memberId === other.memberId;
    const hasParent = previous.parents.some((item) => matches(item, parentRef));
    const existingChild = previous.children.find((item) => matches(item, childRef));
    if (!hasParent && (!existingChild || previous.parents.length !== 1)) {
      return NextResponse.json({ error: 'Склад сім’ї змінився. Оновіть список і виберіть сім’ю знову.' }, { status: 409, headers });
    }
    if (hasParent && existingChild?.parentIds.includes(parentRef.memberId)) {
      return NextResponse.json({ data: family }, { status: 200, headers });
    }
    const next = {
      parents: hasParent ? previous.parents : [...previous.parents, parentRef],
      children: existingChild
        ? previous.children.map((item) => matches(item, childRef)
          ? { ...item, parentIds: [...item.parentIds, parentRef.memberId] } : item)
        : [...previous.children, childRef],
    };
    const input = parseFamily(next);
    if (!input) return NextResponse.json({ error: 'Неможливо додати цей зв’язок до сім’ї.' }, { status: 409, headers });
    const key = familyKey(input.parents);
    if (await Family.exists({ owner, familyKey: key, _id: { $ne: family._id } }).session(dbSession)) {
      return NextResponse.json({ error: 'Сім’я з такими батьками вже існує. Виберіть її зі списку.' }, { status: 409, headers });
    }
    if (!await validateAndLockFamily(owner, input, dbSession, previous)) {
      return NextResponse.json({ error: 'Одну з людей не знайдено. Оновіть сторінку.' }, { status: 409, headers });
    }
    family.set({ ...input, familyKey: key, revision: (family.revision ?? 0) + 1 });
    await family.save({ session: dbSession });
    return NextResponse.json({ data: family }, { status: 200, headers });
  });
}
