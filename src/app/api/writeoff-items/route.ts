import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import connectMongoDB from '@/libs/mongodb';
import User from '@/libs/models/user';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Потрібен вхід.' }, { status: 401, headers });
  await connectMongoDB();
  const user = await User.findById(session.user.id).select('writeoffItems').lean();
  return NextResponse.json({ items: user?.writeoffItems ?? [] }, { headers });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Потрібен вхід.' }, { status: 401, headers });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Некоректний запит.' }, { status: 400, headers }); }
  const input = body as { name?: unknown; unit?: unknown };
  const name = typeof input?.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
  const unit = typeof input?.unit === 'string' ? input.unit.trim().replace(/\s+/g, ' ') : '';
  if (!name || !unit || name.length > 150 || unit.length > 30) return NextResponse.json({ error: 'Вкажіть назву (до 150 символів) та одиницю виміру (до 30 символів).' }, { status: 400, headers });
  await connectMongoDB();
  await User.updateOne({ _id: session.user.id }, { $addToSet: { writeoffItems: { name, unit } } });
  const user = await User.findById(session.user.id).select('writeoffItems').lean();
  return NextResponse.json({ items: user?.writeoffItems ?? [] }, { headers });
}
