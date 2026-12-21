import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import connectMongoDB from '@/libs/mongodb';
import Household from '@/libs/models/object';
import Family from '@/libs/models/family';
import { calculateFamilyStatistics, FamilyRecord } from '@/libs/familyStatistics';
import { calculateStatistics, kyivToday, StatisticsDataError, StatisticsHousehold } from '@/libs/householdStatistics';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const today = kyivToday(new Date());
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Увійдіть, щоб переглянути статистику.' }, { status: 401 });
  }

  const url = new URL(req.url);
  const filters = {
    settlement: url.searchParams.get('settlement') ?? '',
    street: url.searchParams.get('street') ?? '',
  };
  await connectMongoDB();
  const [households, families] = await Promise.all([
    Household.find({ owner: session.user.id })
      .select('account address ground householdMembers').lean<StatisticsHousehold[]>(),
    Family.find({ owner: session.user.id }).lean<FamilyRecord[]>(),
  ]);
  try {
    const data = {
      ...calculateStatistics(households, filters, today),
      families: calculateFamilyStatistics(households, families, filters, today),
    };
    return NextResponse.json({ data }, { status: 200, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof StatisticsDataError) {
      return NextResponse.json({ error: error.message }, { status: 422, headers: { 'Cache-Control': 'private, no-store' } });
    }
    throw error;
  }
}
