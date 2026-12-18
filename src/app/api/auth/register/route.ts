import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import connectMongoDB from '@/libs/mongodb';
import User, { validRegex } from '@/libs/models/user';

export async function POST(req: Request) {
  const { email, password } = await req.json();
  if (!email || !validRegex.test(email) || !password || password.length < 6) {
    return NextResponse.json(
      { error: 'Вкажіть коректний email і пароль не менше 6 символів.' },
      { status: 400 }
    );
  }

  await connectMongoDB();
  const normalizedEmail = email.toLowerCase();
  if (await User.findOne({ email: normalizedEmail })) {
    return NextResponse.json(
      { error: 'Користувач з таким email вже існує.' },
      { status: 409 }
    );
  }

  await User.create({
    email: normalizedEmail,
    password: await bcrypt.hash(password, 12),
  });

  return NextResponse.json({ ok: true }, { status: 201 });
}
