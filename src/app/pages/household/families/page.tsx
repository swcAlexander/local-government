'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import type { FamilyChild, FamilyInput, PersonRef, SavedFamily } from '@/libs/families';
import BackLink from '../BackLink';
import Modal from '../Modal';
import type { Household } from '../household';
import styles from './page.module.scss';

type Family = SavedFamily;
type Choice = PersonRef & { label: string };
const refKey = (ref: PersonRef) => `${ref.householdId}:${ref.memberId}`;

function FamilyForm({ family, people, busy, onSave }: {
  family: Family | null; people: Choice[]; busy: boolean;
  onSave: (input: FamilyInput) => void;
}) {
  const [parents, setParents] = useState<PersonRef[]>(family?.parents ?? []);
  const [children, setChildren] = useState<FamilyChild[]>(family?.children ?? []);
  const [childKey, setChildKey] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const find = (key: string) => people.find((person) => refKey(person) === key);
  const choices = (selected: string) => people.filter((person) =>
    refKey(person) === selected || person.label.toLocaleLowerCase('uk-UA').includes(search.trim().toLocaleLowerCase('uk-UA')));
  const chooseParent = (index: number, key: string) => {
    const ref = find(key);
    const next = parents.filter((_, position) => position !== index);
    if (ref) next.splice(index, 0, { householdId: ref.householdId, memberId: ref.memberId });
    setParents(next);
    setChildKey('');
    setChildren((current) => current.map((child) => ({
      ...child, parentIds: child.parentIds.filter((id) => next.some((parent) => parent.memberId === id)),
    })));
  };
  const addChild = () => {
    const ref = find(childKey);
    if (!ref || unavailable(ref)) return;
    setChildren((current) => [...current, {
      householdId: ref.householdId, memberId: ref.memberId, parentIds: [],
    }]);
    setChildKey('');
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!parents.length) return setError('Виберіть хоча б одного з батьків.');
    if (children.some((child) => child.parentIds.length === 0)) {
      return setError('Для кожної дитини позначте хоча б одного з її батьків.');
    }
    setError('');
    onSave({ parents, children });
  };
  const unavailable = (person: Choice, index?: number) =>
    parents.some((parent, position) => position !== index && refKey(parent) === refKey(person)) ||
    children.some((child) => refKey(child) === refKey(person));

  return (
    <form className={styles.form} onSubmit={submit}>
      <h2>{family ? 'Редагувати сім’ю' : 'Додати сім’ю'}</h2>
      <p>Оберіть одного або двох батьків і позначте, хто є батьком чи матір&apos;ю кожної дитини.</p>
      <label>
        Пошук людей за ПІБ або номером господарства
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      {[0, 1].map((index) => (
        <label key={index}>
          {index === 0 ? 'Перший з батьків' : 'Другий з батьків (необов’язково)'}
          <select value={parents[index] ? refKey(parents[index]) : ''} onChange={(event) => chooseParent(index, event.target.value)}>
            <option value="">Не вибрано</option>
            {choices(parents[index] ? refKey(parents[index]) : '').map((person) => (
              <option key={refKey(person)} value={refKey(person)} disabled={unavailable(person, index)}>{person.label}</option>
            ))}
          </select>
        </label>
      ))}
      <fieldset className={styles.children}>
        <legend>Діти та їхні батьки</legend>
        {children.length === 0 && <p>Дітей ще не додано.</p>}
        {children.map((child) => (
          <div className={styles.child} key={refKey(child)}>
            <strong>{find(refKey(child))?.label ?? 'Запис не знайдено'}</strong>
            {parents.map((parent) => (
              <label className={styles.checkbox} key={refKey(parent)}>
                <input type="checkbox" checked={child.parentIds.includes(parent.memberId)}
                  onChange={(event) => setChildren((current) => current.map((item) =>
                    refKey(item) !== refKey(child) ? item : {
                      ...item,
                      parentIds: event.target.checked
                        ? [...item.parentIds, parent.memberId]
                        : item.parentIds.filter((id) => id !== parent.memberId),
                    }))} />
                {find(refKey(parent))?.label ?? 'Запис не знайдено'}
              </label>
            ))}
            <button type="button" onClick={() => setChildren((current) => current.filter((item) => refKey(item) !== refKey(child)))}>
              Прибрати дитину
            </button>
          </div>
        ))}
        <label>
          Додати дитину
          <select value={childKey} onChange={(event) => setChildKey(event.target.value)}>
            <option value="">Оберіть людину</option>
            {choices(childKey).map((person) => (
              <option key={refKey(person)} value={refKey(person)} disabled={unavailable(person)}>{person.label}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={addChild} disabled={!childKey}>Додати дитину</button>
      </fieldset>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <button className={styles.primary} type="submit" disabled={busy}>{busy ? 'Зберігаємо...' : 'Зберегти сім’ю'}</button>
    </form>
  );
}

export default function FamiliesPage() {
  const { status: sessionStatus, data: session } = useSession();
  const status = sessionStatus === 'authenticated' && !session?.user?.id ? 'unauthenticated' : sessionStatus;
  const [households, setHouseholds] = useState<Household[]>([]);
  const [families, setFamilies] = useState<Family[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<{ family: Family | null } | null>(null);
  const [error, setError] = useState('');
  const people = useMemo(() => households.flatMap((household) =>
    (household.householdMembers ?? []).flatMap((member) => member._id ? [{
      householdId: household._id, memberId: member._id,
      label: `${member.surname} ${member.name} ${member.fatherName} — № ${household.account}, ${typeof member.birthday === 'string' ? member.birthday.slice(0, 10) : 'дата не вказана'}`,
    }] : [])).sort((a, b) => a.label.localeCompare(b.label, 'uk')), [households]);
  const personLabel = (ref: PersonRef) => people.find((person) => refKey(person) === refKey(ref))?.label ?? 'Запис не знайдено';

  useEffect(() => {
    if (status !== 'authenticated') {
      if (status === 'unauthenticated') { setHouseholds([]); setFamilies([]); setEditor(null); }
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    setError('');
    Promise.all([
      fetch('/api/objects', { signal: controller.signal, cache: 'no-store' }),
      fetch('/api/families', { signal: controller.signal, cache: 'no-store' }),
    ]).then(async ([householdResponse, familyResponse]) => {
      if (!householdResponse.ok || !familyResponse.ok) throw new Error('Не вдалося завантажити сім’ї та людей.');
      const [householdData, familyData] = await Promise.all([householdResponse.json(), familyResponse.json()]);
      if (!Array.isArray(householdData.data) || !Array.isArray(familyData.data)) throw new Error('Сервер повернув некоректну відповідь.');
      setHouseholds(householdData.data);
      setFamilies(familyData.data);
    }).catch((reason) => {
      if (!controller.signal.aborted) setLoadError(reason instanceof Error ? reason.message : 'Не вдалося завантажити дані.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [status]);

  const save = async (input: FamilyInput) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(editor?.family ? `/api/families/${editor.family._id}` : '/api/families', {
        method: editor?.family ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editor?.family ? { ...input, revision: editor.family.revision ?? 0 } : input),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Не вдалося зберегти сім’ю.');
      if (!result.data?._id) throw new Error('Сервер повернув некоректну відповідь.');
      const saved: Family = result.data;
      setFamilies((current) => current.some((family) => family._id === saved._id)
        ? current.map((family) => family._id === saved._id ? saved : family) : [saved, ...current]);
      setEditor(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не вдалося зберегти сім’ю.');
    } finally {
      setBusy(false);
    }
  };
  const remove = async (family: Family) => {
    if (!window.confirm('Видалити запис сім’ї та її батьківські зв’язки? Записи людей залишаться.')) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/families/${family._id}?revision=${family.revision ?? 0}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Не вдалося видалити сім’ю.');
      setFamilies((current) => current.filter((item) => item._id !== family._id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не вдалося видалити сім’ю.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className={styles.main}>
      <BackLink />
      <h1>Сім&apos;ї та родинні зв&apos;язки</h1>
      <p>Додавайте людей до господарств, а потім встановлюйте батьківські зв&apos;язки між ними.</p>
      {status === 'loading' && <p>Завантаження...</p>}
      {status === 'unauthenticated' && <p>Увійдіть, щоб переглядати сім&apos;ї.</p>}
      {status === 'authenticated' && (
        <>
          <button type="button" className={styles.primary} disabled={loading || busy || Boolean(loadError)} onClick={() => { setError(''); setEditor({ family: null }); }}>+ Додати сім&apos;ю</button>
          {!editor && error && <p className={styles.error} role="alert">{error}</p>}
          {loading ? <p>Завантаження...</p> : loadError ? <p className={styles.error} role="alert">{loadError} Оновіть сторінку.</p> : families.length === 0 ? <p>Записів про сім&apos;ї поки немає.</p> : (
            <ul className={styles.list}>
              {families.map((family) => (
                <li className={styles.card} key={family._id}>
                  <h2>{family.parents.map(personLabel).join(' / ')}</h2>
                  <p>Дітей у записі: {family.children.length}</p>
                  {family.children.length > 0 && <ul>{family.children.map((child) => (
                    <li key={refKey(child)}>{personLabel(child)} — {family.parents.filter((parent) => child.parentIds.includes(parent.memberId)).map(personLabel).join('; ')}</li>
                  ))}</ul>}
                  <div className={styles.actions}>
                    <button type="button" disabled={busy} onClick={() => { setError(''); setEditor({ family }); }}>Редагувати</button>
                    <button type="button" disabled={busy} onClick={() => remove(family)}>Видалити</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {editor && (
            <Modal title={editor.family ? 'Редагувати сім’ю' : 'Додати сім’ю'} busy={busy} onClose={() => { setEditor(null); setError(''); }}>
              <FamilyForm family={editor.family} people={people} busy={busy} onSave={save} />
              {error && <p className={styles.error} role="alert">{error}</p>}
            </Modal>
          )}
        </>
      )}
    </main>
  );
}
