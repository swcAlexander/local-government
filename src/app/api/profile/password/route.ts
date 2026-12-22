import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import connectMongoDB from '@/libs/mongodb';
import User from '@/libs/models/user';
import { parsePassword } from '@/libs/profile';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status, headers });

// Встановлює пароль для акаунта без пароля (наприклад, створеного через Google)
// або змінює наявний, якщо передано правильний поточний пароль.
export async function PUT(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return fail('Увійдіть до облікового запису.', 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Некоректний запит.', 400);
  }
  const input = parsePassword(body);
  if (!input) return fail('Пароль має містити від 6 символів (до 72 байт).', 400);

  await connectMongoDB();
  const user = await User.findById(session.user.id);
  if (!user) return fail('Увійдіть до облікового запису.', 401);

  if (user.password) {
    const valid = input.currentPassword
      && await bcrypt.compare(input.currentPassword, user.password);
    if (!valid) return fail('Поточний пароль неправильний.', 403);
  }

  user.password = await bcrypt.hash(input.newPassword, 12);
  await user.save();
  return NextResponse.json({ ok: true, hasPassword: true }, { status: 200, headers });
}
