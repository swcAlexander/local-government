import { NextResponse } from 'next/server';
import { validRegex, default as User } from '@/libs/models/user';
import connectMongoDB from '@/libs/mongodb';
import { createPasswordResetToken, PASSWORD_RESET_COOLDOWN_MS, PASSWORD_RESET_TTL_MS } from '@/libs/password-reset';
import { getMailConfig, sendPasswordResetEmail } from '@/libs/email';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const genericResponse = () =>
  NextResponse.json(
    { message: 'Якщо обліковий запис із такою адресою існує, на неї надіслано інструкцію.' },
    { status: 200, headers }
  );

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Некоректний запит.' }, { status: 400, headers });
  }
  const email = body && typeof body === 'object'
    ? (body as Record<string, unknown>).email
    : undefined;
  if (typeof email !== 'string' || !validRegex.test(email)) {
    return NextResponse.json({ error: 'Вкажіть коректний email.' }, { status: 400, headers });
  }

  const appUrl = process.env.NEXTAUTH_URL;
  if (!appUrl) {
    console.error('Password reset unavailable: NEXTAUTH_URL is not configured');
    return NextResponse.json({ error: 'Надсилання листів тимчасово недоступне.' }, { status: 503, headers });
  }
  try {
    getMailConfig();
  } catch (error) {
    console.error('Password reset unavailable: SMTP configuration is invalid', error);
    return NextResponse.json({ error: 'Надсилання листів тимчасово недоступне.' }, { status: 503, headers });
  }

  await connectMongoDB();
  const user = await User.findOne({ email: email.toLowerCase() })
    .select('+resetPasswordToken +resetPasswordExpires +resetPasswordRequestedAt');
  if (!user) return genericResponse();

  const now = new Date();
  if (
    user.resetPasswordRequestedAt
    && now.getTime() - user.resetPasswordRequestedAt.getTime() < PASSWORD_RESET_COOLDOWN_MS
  ) {
    return genericResponse();
  }

  const { token, tokenHash } = createPasswordResetToken();
  user.resetPasswordToken = tokenHash;
  user.resetPasswordExpires = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);
  user.resetPasswordRequestedAt = now;
  await user.save();

  const resetUrl = new URL('/pages/reset-password', appUrl);
  resetUrl.searchParams.set('token', token);
  try {
    await sendPasswordResetEmail(user.email, resetUrl.toString());
  } catch (error) {
    await User.updateOne(
      { _id: user._id, resetPasswordToken: tokenHash },
      { $unset: { resetPasswordToken: 1, resetPasswordExpires: 1, resetPasswordRequestedAt: 1 } }
    );
    console.error('Password reset email delivery failed', error);
    return NextResponse.json({ error: 'Не вдалося надіслати лист. Спробуйте пізніше.' }, { status: 503, headers });
  }

  return genericResponse();
}
