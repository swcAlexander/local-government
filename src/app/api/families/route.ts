import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import connectMongoDB from '@/libs/mongodb';
import Family from '@/libs/models/family';
import { familyKey, inTransaction, parseFamily, validateAndLockFamily } from '@/libs/families';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Увійдіть до облікового запису.' }, { status: 401, headers });
  await connectMongoDB();
  const data = await Family.find({ owner: session.user.id }).sort({ createdAt: -1 }).lean();
  return NextResponse.json({ data }, { status: 200, headers });
}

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
  const input = parseFamily(body);
  if (!input) return NextResponse.json({ error: 'Перевірте склад сім’ї та батьківські зв’язки.' }, { status: 400, headers });
  await connectMongoDB();
  const owner = session.user.id;
  return inTransaction(async (dbSession) => {
    const key = familyKey(input.parents);
    if (await Family.exists({ owner, familyKey: key }).session(dbSession)) {
      return NextResponse.json({ error: 'Сім’я з такими батьками вже існує.' }, { status: 409, headers });
    }
    if (!await validateAndLockFamily(owner, input, dbSession)) {
      return NextResponse.json({ error: 'Одну з вибраних людей не знайдено. Оновіть сторінку.' }, { status: 409, headers });
    }
    const [data] = await Family.create([{ ...input, owner, familyKey: key }], { session: dbSession });
    return NextResponse.json({ data }, { status: 201, headers });
  });
}
