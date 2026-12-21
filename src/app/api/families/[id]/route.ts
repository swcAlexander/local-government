import { getServerSession } from 'next-auth';
import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import connectMongoDB from '@/libs/mongodb';
import Family from '@/libs/models/family';
import { familyInputFromRecord, familyKey, inTransaction, parseFamily, validateAndLockFamily } from '@/libs/families';

type Context = { params: { id: string } };
const headers = { 'Cache-Control': 'private, no-store' };

export async function PUT(req: Request, { params }: Context) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Увійдіть до облікового запису.' }, { status: 401, headers });
  if (!mongoose.isValidObjectId(params.id)) return NextResponse.json({ error: 'Некоректний ідентифікатор.' }, { status: 400, headers });
  let body: unknown;
  try {
    body = await req.json();
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'Некоректний запит.' }, { status: 400, headers });
    throw error;
  }
  const input = parseFamily(body);
  const revision = body && typeof body === 'object' && 'revision' in body ? body.revision : undefined;
  if (!input || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER) {
    return NextResponse.json({ error: 'Перевірте склад сім’ї та версію запису.' }, { status: 400, headers });
  }
  await connectMongoDB();
  const owner = session.user.id;
  return inTransaction(async (dbSession) => {
    const family = await Family.findOne({ _id: params.id, owner }).session(dbSession);
    if (!family) return NextResponse.json({ error: 'Сім’ю не знайдено.' }, { status: 404, headers });
    if ((family.revision ?? 0) !== revision) {
      return NextResponse.json({ error: 'Сім’ю вже змінено. Оновіть сторінку та повторіть зміни.' }, { status: 409, headers });
    }
    const key = familyKey(input.parents);
    if (await Family.exists({ owner, familyKey: key, _id: { $ne: family._id } }).session(dbSession)) {
      return NextResponse.json({ error: 'Сім’я з такими батьками вже існує.' }, { status: 409, headers });
    }
    const previous = familyInputFromRecord(family);
    if (!await validateAndLockFamily(owner, input, dbSession, previous)) {
      return NextResponse.json({ error: 'Одну з вибраних людей не знайдено. Оновіть сторінку.' }, { status: 409, headers });
    }
    family.set({ ...input, familyKey: key, revision: revision + 1 });
    await family.save({ session: dbSession });
    return NextResponse.json({ data: family }, { status: 200, headers });
  });
}

export async function DELETE(req: Request, { params }: Context) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Увійдіть до облікового запису.' }, { status: 401, headers });
  if (!mongoose.isValidObjectId(params.id)) return NextResponse.json({ error: 'Некоректний ідентифікатор.' }, { status: 400, headers });
  const rawRevision = new URL(req.url).searchParams.get('revision');
  const revision = rawRevision !== null && /^\d+$/.test(rawRevision) ? Number(rawRevision) : NaN;
  if (!Number.isSafeInteger(revision)) return NextResponse.json({ error: 'Некоректна версія сім’ї.' }, { status: 400, headers });
  await connectMongoDB();
  const owner = session.user.id;
  const version = revision === 0 ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] } : { revision };
  const deleted = await Family.findOneAndDelete({ _id: params.id, owner, ...version });
  if (!deleted) {
    const exists = await Family.exists({ _id: params.id, owner });
    return exists
      ? NextResponse.json({ error: 'Сім’ю вже змінено. Оновіть сторінку перед видаленням.' }, { status: 409, headers })
      : NextResponse.json({ error: 'Сім’ю не знайдено.' }, { status: 404, headers });
  }
  return NextResponse.json({ message: 'Сім’ю видалено.' }, { status: 200, headers });
}
