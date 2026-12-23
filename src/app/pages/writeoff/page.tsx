'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import styles from './page.module.scss';

type SavedItem = { name: string; unit: string };
type Profile = { actDate?: string; actCommunity?: string; organization?: string; edrpou?: string; fullName?: string; position?: string; actCommissionChair?: string; actCommissionChairPosition?: string; actApproverName?: string; actApproverPosition?: string; actCommissionMembers?: string[] };

export default function WriteoffPage() {
  const { status } = useSession();
  const [profile, setProfile] = useState<Profile>({});
  const [items, setItems] = useState<SavedItem[]>([]);
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [basis, setBasis] = useState('');
  const [description, setDescription] = useState('');
  const [nomenclature, setNomenclature] = useState('');
  const [mainAccount, setMainAccount] = useState('');
  const [correspondentAccount, setCorrespondentAccount] = useState('');
  const [orderDate, setOrderDate] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [serviceTerm, setServiceTerm] = useState('');
  const [itemsCountText, setItemsCountText] = useState('');
  const [amountText, setAmountText] = useState('');
  const [remarks, setRemarks] = useState('');
  const [notice, setNotice] = useState('');
  const [date, setDate] = useState('');
  const [actNumber, setActNumber] = useState('');
  const sum = useMemo(() => Math.round((Number(quantity) || 0) * (Number(price) || 0) * 100) / 100, [quantity, price]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    Promise.all([fetch('/api/profile', { cache: 'no-store' }).then((r) => r.json()), fetch('/api/writeoff-items', { cache: 'no-store' }).then((r) => r.json())])
      .then(([p, saved]) => { setProfile(p.data || {}); setDate(p.data?.actDate || new Date().toISOString().slice(0, 10)); setItems(saved.items || []); })
      .catch(() => setNotice('Не вдалося завантажити дані.'));
  }, [status]);

  const chooseItem = (value: string) => {
    setSelected(value);
    const item = items.find((entry) => entry.name === value);
    setName(item?.name || value);
    if (item) setUnit(item.unit);
  };

  const saveItem = async () => {
    const response = await fetch('/api/writeoff-items', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, unit }) });
    const body = await response.json();
    if (!response.ok) { setNotice(body.error || 'Не вдалося зберегти позицію.'); return; }
    setItems(body.items);
    setSelected(name);
    setNotice('Найменування та одиницю виміру збережено для наступних актів.');
  };

  const downloadWord = async () => {
    setNotice('Формування Word-файла…');
    try {
      const response = await fetch('/api/writeoff-document', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, nomenclature, unit, quantity, price, sum: quantity || price ? sum.toFixed(2) : '', basis, serviceTerm, mainAccount, correspondentAccount, orderDate, orderNumber, itemsCountText, amountText, remarks, date, actNumber }),
      });
      if (!response.ok) { setNotice('Не вдалося сформувати Word-файл.'); return; }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Акт-списання-${actNumber || 'без-номера'}.docx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Word-файл сформовано.');
    } catch {
      setNotice('Не вдалося сформувати Word-файл.');
    }
  };

  if (status === 'loading') return <main className={styles.page}>Завантаження…</main>;
  if (status !== 'authenticated') return <main className={styles.page}><h1>Акт списання</h1><p>Увійдіть, щоб сформувати акт.</p></main>;

  return <main className={styles.page}>
    <section className={styles.editor}>
      <a href="/pages/documents">← Документи</a>
      <h1>Акт списання</h1>
      <p>Реквізити громади та комісії беруться з профілю. Додаткові поля необов’язкові: їхні підписи залишаються в документі, а незаповнені значення лишаються порожніми. Позиції довідника зберігаються лише у вашому обліковому записі.</p>
      <label>Збережене майно<select value={selected} onChange={(event) => chooseItem(event.target.value)}><option value="">Нове найменування</option>{items.map((item) => <option key={`${item.name}:${item.unit}`} value={item.name}>{item.name} ({item.unit})</option>)}</select></label>
      <div className={styles.grid}>
        <label>Найменування майна<input value={name} onChange={(event) => setName(event.target.value)} maxLength={150} /></label>
        <label>Одиниця виміру<input list="units" value={unit} onChange={(event) => setUnit(event.target.value)} maxLength={30} /><datalist id="units">{Array.from(new Set(items.map((item) => item.unit))).map((value) => <option key={value} value={value} />)}</datalist></label>
        <label>Кількість<input type="number" min="0" step="0.001" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
        <label>Ціна за одиницю, грн<input type="number" min="0" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
        <label>Сума, грн<input value={sum.toFixed(2)} readOnly /></label>
        <label>Дата акта<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label>Номер акта<input value={actNumber} onChange={(event) => setActNumber(event.target.value)} maxLength={30} /></label>
        <label>Номенклатурний номер<input value={nomenclature} onChange={(event) => setNomenclature(event.target.value)} maxLength={80} /></label>
        <label>Основний рахунок<input value={mainAccount} onChange={(event) => setMainAccount(event.target.value)} maxLength={80} /></label>
        <label>Кореспондентський рахунок<input value={correspondentAccount} onChange={(event) => setCorrespondentAccount(event.target.value)} maxLength={80} /></label>
        <label>Дата наказу про призначення комісії<input type="date" value={orderDate} onChange={(event) => setOrderDate(event.target.value)} /></label>
        <label>Номер наказу<input value={orderNumber} onChange={(event) => setOrderNumber(event.target.value)} maxLength={80} /></label>
        <label>Строк перебування в експлуатації<input value={serviceTerm} onChange={(event) => setServiceTerm(event.target.value)} maxLength={150} /></label>
        <label>Кількість найменувань словами<input value={itemsCountText} onChange={(event) => setItemsCountText(event.target.value)} maxLength={150} /></label>
        <label>Загальна сума словами<input value={amountText} onChange={(event) => setAmountText(event.target.value)} maxLength={250} /></label>
      </div>
      <label>Опис (марка, ґатунок тощо)<textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} /></label>
      <label>Підстава непридатності<textarea rows={3} value={basis} onChange={(event) => setBasis(event.target.value)} maxLength={500} /></label>
      <label>Окремі зауваження комісії<textarea rows={3} value={remarks} onChange={(event) => setRemarks(event.target.value)} maxLength={1000} /></label>
      {notice && <p role="status">{notice}</p>}
      <div className={styles.actions}><button type="button" onClick={saveItem} disabled={!name.trim() || !unit.trim()}>Зберегти найменування</button><button type="button" onClick={downloadWord}>Завантажити Word</button><button type="button" onClick={() => window.print()}>Друкувати / зберегти PDF</button></div>
    </section>
    <article className={styles.document}>
      <p className={styles.center}>{profile.actCommunity || profile.organization || 'Назва установи'}</p>
      <p>ЗАТВЕРДЖУЮ: {profile.actApproverPosition || ''} ____________________ {profile.actApproverName || ''}</p>
      <p className={styles.center}>АКТ СПИСАННЯ</p>
      <p className={styles.center}>№ {actNumber || '____'}</p>
      <p>Акт списання № {actNumber}　Дата: {date}　ЄДРПОУ: {profile.edrpou || ''}</p>
      <p>Номенклатурний номер: {nomenclature}</p><p>Основний рахунок: {mainAccount}　Кореспондентський рахунок: {correspondentAccount}</p>
      <p>Комісія, призначена наказом від {orderDate} № {orderNumber}, у складі:</p>
      <p>Голова комісії — {profile.actCommissionChair || profile.fullName || 'не вказано'}, {profile.actCommissionChairPosition || profile.position || ''}</p>
      {(profile.actCommissionMembers || []).filter(Boolean).map((member, index) => <p key={`${index}-${member}`}>Член комісії — {member}</p>)}
      <p>провела перевірку майна, що стало непридатним, та встановила, що воно підлягає списанню:</p>
      <table><thead><tr><th>№</th><th>Номенклатурний номер</th><th>Найменування та опис</th><th>Одиниця виміру</th><th>Кількість</th><th>Ціна за одиницю</th><th>Сума</th><th>Строк експлуатації</th><th>Підстава непридатності</th></tr></thead><tbody><tr><td>1</td><td>{nomenclature}</td><td>{[name, description].filter(Boolean).join(' — ')}</td><td>{unit}</td><td>{quantity}</td><td>{price}</td><td>{quantity || price ? sum.toFixed(2) : ''}</td><td>{serviceTerm}</td><td>{basis}</td></tr><tr><th colSpan={6}>Усього за актом</th><th>{quantity || price ? sum.toFixed(2) : ''}</th><td colSpan={2} /></tr></tbody></table>
      <p>Списано найменувань: {itemsCountText}</p><p>Загальна сума словами: {amountText}</p>
      <p>Окремі зауваження комісії: {remarks}</p>
      <p>Голова комісії: ____________________ {profile.actCommissionChair || profile.fullName || ''}</p>
      {(profile.actCommissionMembers || []).filter(Boolean).map((member, index) => <p key={`signature-${index}-${member}`}>Член комісії: ____________________ {member}</p>)}
      <p>«____» ______________ {date.slice(0, 4) || '20__'} р.</p>
    </article>
  </main>;
}
