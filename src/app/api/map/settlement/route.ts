import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import connectMongoDB from '@/libs/mongodb';
import User from '@/libs/models/user';
import { normalizeKatottg, parseSettlementResults } from '@/libs/mapSettlement';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Увійдіть до облікового запису.' }, { status: 401, headers });
  }

  await connectMongoDB();
  const user = await User.findById(session.user.id).select('katottg').lean<{ katottg?: string } | null>();
  if (!user) {
    return NextResponse.json({ error: 'Обліковий запис не знайдено.' }, { status: 404, headers });
  }
  if (!user.katottg?.trim()) {
    return NextResponse.json({ status: 'missing' }, { headers });
  }
  const code = normalizeKatottg(user.katottg);
  if (!code) {
    return NextResponse.json({ status: 'invalid' }, { headers });
  }

  const query = `SELECT ?place ?coord WHERE { ?place wdt:P9435 "${code}"; wdt:P625 ?coord; wdt:P31/wdt:P279* wd:Q486972. } LIMIT 2`;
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
    return NextResponse.json(parseSettlementResults(data), { headers });
  } catch (error) {
    console.error('Settlement lookup failed', error);
    return NextResponse.json({ error: 'Сервіс пошуку координат тимчасово недоступний.' }, { status: 503, headers });
  }
}
