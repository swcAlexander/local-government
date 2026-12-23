import JSZip from 'jszip';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions';
import connectMongoDB from '@/libs/mongodb';
import User from '@/libs/models/user';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const esc = (value: unknown) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const paragraph = (label: string, value = '') => `<w:p><w:r><w:t xml:space="preserve">${esc(label)}${esc(value)}</w:t></w:r></w:p>`;
const cell = (value: unknown, width: number, bold = false) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr><w:p><w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(value)}</w:t></w:r></w:p></w:tc>`;
const row = (values: unknown[], widths: number[], bold = false) => `<w:tr>${values.map((value, index) => cell(value, widths[index], bold)).join('')}</w:tr>`;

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
  const user = await User.findById(session.user.id).select('organization actCommunity edrpou fullName position actCommissionChair actCommissionChairPosition actApproverName actApproverPosition actCommissionMembers').lean();
  if (!user) return NextResponse.json({ error: 'Користувача не знайдено.' }, { status: 401, headers });

  const widths = [500, 950, 2400, 800, 800, 1000, 1000, 1100, 2500];
  const headersRow = ['№', 'Номенклатурний номер', 'Найменування та опис (марка, ґатунок тощо)', 'Одиниця виміру', 'Кількість', 'Ціна за одиницю', 'Сума', 'Строк експлуатації', 'Підстава непридатності'];
  const itemName = text('name', 150);
  const description = text('description');
  const item = [
    '1', text('nomenclature', 80), [itemName, description].filter(Boolean).join(' — '), text('unit', 30),
    text('quantity', 40), text('price', 40), text('sum', 40), text('serviceTerm', 150), text('basis'),
  ];
  const community = user.actCommunity || user.organization || '';
  const members: string[] = Array.isArray(user.actCommissionMembers) ? user.actCommissionMembers.filter((entry: unknown): entry is string => typeof entry === 'string' && Boolean(entry.trim())) : [];
  const chair = user.actCommissionChair || user.fullName || '';
  const chairPosition = user.actCommissionChairPosition || user.position || '';
  const body = [
    paragraph('', community),
    paragraph('ЗАТВЕРДЖУЮ: ', `${user.actApproverPosition || ''} ____________________ ${user.actApproverName || ''}`),
    paragraph('АКТ СПИСАННЯ'),
    paragraph('№ ', text('actNumber', 30)),
    paragraph('Дата: ', text('date', 20)),
    paragraph('Ідентифікаційний код ЄДРПОУ: ', user.edrpou || ''),
    paragraph('Номенклатурний номер: ', text('nomenclature', 80)),
    paragraph('Основний рахунок: ', text('mainAccount', 80)),
    paragraph('Кореспондентський рахунок: ', text('correspondentAccount', 80)),
    paragraph('Комісія, призначена наказом від ', `${text('orderDate', 20)} № ${text('orderNumber', 80)}, у складі:`),
    paragraph('Голова комісії — ', `${chair}${chairPosition ? `, ${chairPosition}` : ''}`),
    ...members.map((member) => paragraph('Член комісії — ', member)),
    paragraph('Комісія провела перевірку матеріалів, що стали непридатними, та встановила, що описані нижче цінності підлягають списанню та вилученню з обліку:'),
    `<w:tbl><w:tblPr><w:tblW w:w="11050" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4"/><w:left w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:right w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/><w:insideV w:val="single" w:sz="4"/></w:tblBorders></w:tblPr><w:tblGrid>${widths.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>${row(headersRow, widths, true)}${row(item, widths)}${row(['', '', '', '', '', 'Усього за актом', text('sum', 40), '', ''], widths, true)}</w:tbl>`,
    paragraph('Кількість найменувань словами: ', text('itemsCountText', 150)),
    paragraph('Загальна сума, грн: ', text('sum', 40)),
    paragraph('Загальна сума словами: ', text('amountText', 250)),
    paragraph('Окремі зауваження комісії: ', text('remarks', 1000)),
    paragraph('Голова комісії: ____________________ ', chair),
    ...members.map((member) => paragraph('Член комісії: ____________________ ', member)),
    paragraph('Дата підписання: ', text('date', 20)),
  ].join('');
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>`;
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/document.xml', documentXml);
  const file = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return new NextResponse(file, { status: 200, headers: { ...headers, 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Content-Disposition': 'attachment; filename="writeoff.docx"' } });
}
