import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import User from '@/libs/models/user';
import { connectAuthDB, createTwoFactorSetup, enableTwoFactor, verifyTwoFactor } from '@/libs/two-factor';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

export async function POST(req: Request) {
  const origin = req.headers.get('origin');
  if ((origin && origin !== new URL(req.url).origin) ||
      !req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return fail('Некоректний запит.', 400);
  }
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || !session.authSessionId || session.authVersion === undefined) {
    return fail('Увійдіть до облікового запису.', 401);
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Некоректний запит.', 400);
  }
  if (!body || typeof body !== 'object') return fail('Некоректний запит.', 400);
  const input = body as Record<string, unknown>;

  try {
    await connectAuthDB();
    if (input.action === 'setup') {
      if (!session.twoFactorCanConfigure) {
        return fail('Для налаштування вийдіть і знову увійдіть до облікового запису.', 403);
      }
      const user = await User.findById(session.user.id).select('email twoFactorEnabled')
        .lean<{ email: string; twoFactorEnabled?: boolean } | null>();
      if (!user || user.twoFactorEnabled) return fail('Двофакторний захист уже увімкнено.', 409);
      const setup = await createTwoFactorSetup(session.user.id, session.authSessionId, user.email);
      return NextResponse.json(setup, { headers });
    }
    if (input.action === 'enable') {
      if (!session.twoFactorCanConfigure) {
        return fail('Для налаштування вийдіть і знову увійдіть до облікового запису.', 403);
      }
      if (typeof input.setup !== 'string' || input.setup.length > 4096 ||
          typeof input.code !== 'string' || input.code.length > 64) {
        return fail('Некоректний запит.', 400);
      }
      const codes = await enableTwoFactor(
        session.user.id, session.authSessionId, session.authVersion, input.setup, input.code
      );
      if (!codes) return fail('Код недійсний, час налаштування минув або забагато спроб. Спробуйте пізніше.', 400);
      return NextResponse.json({ codes }, { headers });
    }
    if (input.action === 'disable') {
      if (typeof input.code !== 'string' || input.code.length > 64) return fail('Некоректний запит.', 400);
      const disabled = await verifyTwoFactor(session.user.id, session.authVersion, input.code, true);
      if (!disabled) return fail('Код недійсний або забагато спроб. Спробуйте пізніше.', 400);
      return NextResponse.json({ ok: true }, { headers });
    }
    return fail('Некоректний запит.', 400);
  } catch (error) {
    console.error('Two-factor configuration failed', error);
    return fail('Налаштування двофакторного захисту тимчасово недоступне.', 503);
  }
}
