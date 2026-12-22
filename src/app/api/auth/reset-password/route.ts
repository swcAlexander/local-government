import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import connectMongoDB from '@/libs/mongodb';
import User from '@/libs/models/user';
import { parsePassword } from '@/libs/profile';
import { hashPasswordResetToken } from '@/libs/password-reset';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Некоректний запит.' }, { status: 400, headers });
  }
  const source = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const token = source.token;
  const input = parsePassword({ newPassword: source.newPassword });
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) || !input) {
    return NextResponse.json(
      { error: 'Посилання недійсне або строк його дії минув. Запитайте нове посилання.' },
      { status: 400, headers }
    );
  }

  await connectMongoDB();
  const password = await bcrypt.hash(input.newPassword, 12);
  const user = await User.findOneAndUpdate(
    {
      resetPasswordToken: hashPasswordResetToken(token),
      resetPasswordExpires: { $gt: new Date() },
    },
    {
      $set: { password },
      $unset: {
        resetPasswordToken: 1,
        resetPasswordExpires: 1,
        resetPasswordRequestedAt: 1,
      },
    },
    { new: true }
  );
  if (!user) {
    return NextResponse.json(
      { error: 'Посилання недійсне або строк його дії минув. Запитайте нове посилання.' },
      { status: 400, headers }
    );
  }

  return NextResponse.json({ ok: true }, { status: 200, headers });
}
