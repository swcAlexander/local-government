import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import connectMongoDB from '@/libs/mongodb';
import User from '@/libs/models/user';
import { parseProfile } from '@/libs/profile';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

const unauthorized = () =>
  NextResponse.json({ error: 'Увійдіть до облікового запису.' }, { status: 401, headers });

const toDto = (user: {
  email: string;
  fullName?: string;
  position?: string;
  settlement?: string;
  organization?: string;
  katottg?: string;
  phone?: string;
  edrpou?: string;
  shortName?: string;
  actDate?: string;
  actCommunity?: string;
  actCommissionChair?: string;
  actCommissionChairPosition?: string;
  actApproverName?: string;
  actApproverPosition?: string;
  actCommissionMembers?: string[];
  avatarURL?: string;
  password?: string;
  googleId?: string;
  twoFactorEnabled?: boolean;
}) => ({
  email: user.email,
  fullName: user.fullName ?? '',
  position: user.position ?? '',
  settlement: user.settlement ?? '',
  organization: user.organization ?? '',
  katottg: user.katottg ?? '',
  phone: user.phone ?? '',
  edrpou: user.edrpou ?? '',
  shortName: user.shortName ?? '',
  actDate: user.actDate ?? '',
  actCommunity: user.actCommunity ?? '',
  actCommissionChair: user.actCommissionChair ?? '',
  actCommissionChairPosition: user.actCommissionChairPosition ?? '',
  actApproverName: user.actApproverName ?? '',
  actApproverPosition: user.actApproverPosition ?? '',
  actCommissionMembers: user.actCommissionMembers ?? [],
  avatarURL: user.avatarURL ?? '',
  hasPassword: Boolean(user.password),
  hasGoogle: Boolean(user.googleId),
  twoFactorEnabled: Boolean(user.twoFactorEnabled),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return unauthorized();
  await connectMongoDB();
  const user = await User.findById(session.user.id).lean();
  if (!user) return unauthorized();
  return NextResponse.json({ data: toDto(user as never) }, { status: 200, headers });
}

export async function PATCH(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return unauthorized();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Некоректний запит.' }, { status: 400, headers });
  }
  const input = parseProfile(body);
  if (!input) {
    return NextResponse.json(
      { error: 'Перевірте поля: кожне не довше 150 символів.' },
      { status: 400, headers }
    );
  }

  await connectMongoDB();
  const user = await User.findByIdAndUpdate(session.user.id, { $set: input }, { new: true }).lean();
  if (!user) return unauthorized();
  return NextResponse.json({ data: toDto(user as never) }, { status: 200, headers });
}
