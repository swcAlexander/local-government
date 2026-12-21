import { getServerSession } from 'next-auth';
import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import connectMongoDB from '@/libs/mongodb';
import Family from '@/libs/models/family';
import { familyKey, FamilyInput, inTransaction, parseFamily, validateAndLockFamily } from '@/libs/families';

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
  if (!input) return NextResponse.json({ error: 'Перевірте склад сім’ї та батьківські зв’язки.' }, { status: 400, headers });
  await connectMongoDB();
  const owner = session.user.id;
  return inTransaction(async (dbSession) => {
    const family = await Family.findOne({ _id: params.id, owner }).session(dbSession);
    if (!family) return NextResponse.json({ error: 'Сім’ю не знайдено.' }, { status: 404, headers });
    const key = familyKey(input.parents);
    if (await Family.exists({ owner, familyKey: key, _id: { $ne: family._id } }).session(dbSession)) {
      return NextResponse.json({ error: 'Сім’я з такими батьками вже існує.' }, { status: 409, headers });
    }
    const previous: FamilyInput = {
      parents: family.parents.map((item: { householdId: mongoose.Types.ObjectId; memberId: mongoose.Types.ObjectId }) => ({
        householdId: String(item.householdId), memberId: String(item.memberId),
      })),
      children: family.children.map((item: { householdId: mongoose.Types.ObjectId; memberId: mongoose.Types.ObjectId; parentIds: mongoose.Types.ObjectId[] }) => ({
        householdId: String(item.householdId), memberId: String(item.memberId), parentIds: item.parentIds.map(String),
      })),
    };
    if (!await validateAndLockFamily(owner, input, dbSession, previous)) {
      return NextResponse.json({ error: 'Одну з вибраних людей не знайдено. Оновіть сторінку.' }, { status: 409, headers });
    }
    family.set({ ...input, familyKey: key });
    await family.save({ session: dbSession });
    return NextResponse.json({ data: family }, { status: 200, headers });
  });
}

export async function DELETE(_req: Request, { params }: Context) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Увійдіть до облікового запису.' }, { status: 401, headers });
  if (!mongoose.isValidObjectId(params.id)) return NextResponse.json({ error: 'Некоректний ідентифікатор.' }, { status: 400, headers });
  await connectMongoDB();
  const deleted = await Family.findOneAndDelete({ _id: params.id, owner: session.user.id });
  if (!deleted) return NextResponse.json({ error: 'Сім’ю не знайдено.' }, { status: 404, headers });
  return NextResponse.json({ message: 'Сім’ю видалено.' }, { status: 200, headers });
}
