import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import connectMongoDB from '@/libs/mongodb';
import User from '@/libs/models/user';
import {
  getManualMapLocation,
  normalizeKatottg,
  parseMapPoint,
  parseSettlementResults,
  type ManualMapLocation,
} from '@/libs/mapSettlement';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

interface UserLocation {
  katottg?: string;
  settlement?: string;
  manualMapLocation?: ManualMapLocation;
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Увійдіть до облікового запису.' }, { status: 401, headers });
  }

  await connectMongoDB();
  const user = await User.findById(session.user.id)
    .select('katottg settlement manualMapLocation').lean<UserLocation | null>();
  if (!user) {
    return NextResponse.json({ error: 'Обліковий запис не знайдено.' }, { status: 404, headers });
  }
  const manual = getManualMapLocation(user);
  const fallback = (reason: 'missing' | 'invalid' | 'not-found' | 'ambiguous' | 'unavailable') =>
    manual
      ? NextResponse.json({ status: 'found', ...manual, source: 'manual', reason }, { headers })
      : reason === 'unavailable'
        ? NextResponse.json({ error: 'Сервіс пошуку координат тимчасово недоступний.' }, { status: 503, headers })
        : NextResponse.json({ status: reason }, { headers });

  if (!user.katottg?.trim()) return fallback('missing');
  const code = normalizeKatottg(user.katottg);
  if (!code) return fallback('invalid');

  const query = `SELECT ?place ?coord WHERE { ?place wdt:P9435 "${code}"; wdt:P625 ?coord; wdt:P31/wdt:P279* wd:Q486972. } LIMIT 21`;
  const url = new URL('https://query.wikidata.org/sparql');
  url.searchParams.set('query', query);
  url.searchParams.set('format', 'json');
  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/sparql-results+json',
        'User-Agent': 'LocalGovernmentMap/1.0 (https://github.com/swcAlexander/local-government)',
      },
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Wikidata HTTP ${response.status}`);
    const data: unknown = await response.json();
    const result = parseSettlementResults(data);
    return result.status === 'found'
      ? NextResponse.json(result, { headers })
      : fallback(result.status);
  } catch (error) {
    console.error('Settlement lookup failed', error);
    return fallback('unavailable');
  }
}

export async function PUT(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Увійдіть до облікового запису.' }, { status: 401, headers });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Некоректний запит.' }, { status: 400, headers });
  }
  const point = parseMapPoint(body);
  if (!point) {
    return NextResponse.json({ error: 'Некоректні координати точки.' }, { status: 400, headers });
  }

  await connectMongoDB();
  const user = await User.findById(session.user.id)
    .select('katottg settlement').lean<UserLocation | null>();
  if (!user) {
    return NextResponse.json({ error: 'Обліковий запис не знайдено.' }, { status: 404, headers });
  }
  const updated = await User.findOneAndUpdate(
    {
      _id: session.user.id,
      katottg: user.katottg ?? null,
      settlement: user.settlement ?? null,
    },
    {
      $set: {
        manualMapLocation: {
          ...point,
          katottg: user.katottg ?? '',
          settlement: user.settlement ?? '',
        },
      },
    },
    { new: true, runValidators: true }
  );
  if (!updated) {
    return NextResponse.json({ error: 'Профіль змінився. Оновіть сторінку та виберіть точку знову.' }, { status: 409, headers });
  }
  return NextResponse.json({ ok: true }, { headers });
}
