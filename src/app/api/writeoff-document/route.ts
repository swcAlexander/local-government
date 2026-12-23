import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import JSZip from 'jszip';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import connectMongoDB from '@/libs/mongodb';
import User from '@/libs/models/user';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const escapeXml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const dateLabel = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day)));
};

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Потрібен вхід.' }, { status: 401, headers });
  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: 'Некоректний запит.' }, { status: 400, headers }); }
  if (!raw || typeof raw !== 'object') return NextResponse.json({ error: 'Некоректні дані акта.' }, { status: 400, headers });
  const input = raw as Record<string, unknown>;
  const text = (field: string, max = 500) => {
    const value = input[field];
    if (typeof value === 'string') return value.trim().slice(0, max);
    if (typeof value === 'number' && Number.isFinite(value)) return String(value).slice(0, max);
    return '';
  };

  await connectMongoDB();
  const user = await User.findById(session.user.id)
    .select('organization actCommunity edrpou fullName position shortName actCommissionChair actCommissionChairPosition actApproverName actCommissionMembers')
    .lean();
  if (!user) return NextResponse.json({ error: 'Користувача не знайдено.' }, { status: 401, headers });

  const memberNames: string[] = Array.isArray(user.actCommissionMembers)
    ? user.actCommissionMembers.filter((member: unknown): member is string => typeof member === 'string' && Boolean(member.trim()))
    : [];
  const date = dateLabel(text('date', 20));
  const orderDate = dateLabel(text('orderDate', 20));
  const itemDescription = [text('name', 150), text('description')].filter(Boolean).join(' — ');
  const values: Record<string, string> = {
    COMMUNITY: user.actCommunity || user.organization || '',
    EDRPOU: user.edrpou || '',
    APPROVER_NAME: user.actApproverName || '',
    NOMENCLATURE: text('nomenclature', 80),
    MAIN_ACCOUNT: text('mainAccount', 80),
    CORRESPONDENT_ACCOUNT: text('correspondentAccount', 80),
    ACT_NUMBER: text('actNumber', 30),
    ACT_DATE: date,
    ORDER_DATE: orderDate,
    ORDER_NUMBER: text('orderNumber', 80),
    CHAIR_NAME: user.actCommissionChair || user.fullName || '',
    CHAIR_POSITION: user.actCommissionChairPosition || user.position || '',
    MEMBERS: memberNames.join('; '),
    ITEM_DESCRIPTION: itemDescription,
    UNIT: text('unit', 30),
    QUANTITY: text('quantity', 40),
    UNIT_PRICE: text('price', 40),
    TOTAL_SUM: text('sum', 40),
    SERVICE_TERM: text('serviceTerm', 150),
    UNFIT_BASIS: text('basis'),
    ITEMS_COUNT: text('itemsCountText', 150),
    TOTAL_WORDS: text('amountText', 250),
    REMARKS: text('remarks', 1000),
    CHAIR_SHORT: user.shortName || user.actCommissionChair || user.fullName || '',
    MEMBERS_SHORT: memberNames.join('                         '),
    SIGN_DATE: date,
  };

  const templatePath = join(process.cwd(), 'public', 'templates', 'writeoff-act-template.docx');
  const template = await readFile(templatePath);
  const archive = await JSZip.loadAsync(template);
  const documentFile = archive.file('word/document.xml');
  if (!documentFile) return NextResponse.json({ error: 'Шаблон акта не знайдено.' }, { status: 500, headers });
  let documentXml = await documentFile.async('string');
  for (const [key, value] of Object.entries(values)) {
    documentXml = documentXml.replaceAll(`{{${key}}}`, escapeXml(value));
  }
  archive.file('word/document.xml', documentXml);
  const file = await archive.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return new NextResponse(file, {
    status: 200,
    headers: {
      ...headers,
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': 'attachment; filename="writeoff.docx"',
    },
  });
}
