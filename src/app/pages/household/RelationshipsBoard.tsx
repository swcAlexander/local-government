'use client';

import { DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { PersonRef, SavedFamily } from '@/libs/families';
import type { Household } from './household';
import type { Member } from './MembersPanel';
import styles from './members.module.scss';

type BoardPerson = PersonRef & { member: Member; account: string; external: boolean };
type Edge = { child: BoardPerson; parent: BoardPerson };
type FamilyChoice = { id: string | null; label: string };
type PendingLink = { child: BoardPerson; parent: BoardPerson; choices: FamilyChoice[] };
type Line = { key: string; path: string };

const keyOf = (person: PersonRef) => `${person.householdId}:${person.memberId}`;
const samePerson = (first: PersonRef, second: PersonRef) => keyOf(first) === keyOf(second);
const fullName = (person: BoardPerson) => [person.member.surname, person.member.name, person.member.fatherName].filter(Boolean).join(' ');
const formatDate = (value?: string | null) => value ? new Date(value).toLocaleDateString('uk-UA') : '—';
const inputDate = (value?: string | null) => value?.slice(0, 10) ?? '';
const localToday = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
};

export default function RelationshipsBoard({ householdId, members, households, disabled, onEdit, onDelete, onBusyChange }: {
  householdId: string;
  members: Member[];
  households: Household[];
  disabled: boolean;
  onEdit: (member: Member) => void;
  onDelete: (member: Member) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [families, setFamilies] = useState<SavedFamily[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [externalKeys, setExternalKeys] = useState<string[]>([]);
  const [externalSearch, setExternalSearch] = useState('');
  const [externalChoice, setExternalChoice] = useState('');
  const [childChoice, setChildChoice] = useState<BoardPerson | null>(null);
  const [parentChoice, setParentChoice] = useState('');
  const [pending, setPending] = useState<PendingLink | null>(null);
  const [familyChoice, setFamilyChoice] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [dragged, setDragged] = useState('');
  const boardRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLLIElement>());
  const draggedRef = useRef('');

  const currentAccount = households.find((item) => item._id === householdId)?.account ?? '';
  const localPeople = useMemo(() => members.flatMap((member) => member._id ? [{
    householdId, memberId: member._id, member, account: currentAccount, external: false,
  }] : []), [members, householdId, currentAccount]);
  const externalPeople = useMemo(() => households.flatMap((household) => household._id === householdId ? [] :
    (household.householdMembers ?? []).flatMap((member) => member._id ? [{
      householdId: household._id, memberId: member._id, member, account: household.account, external: true,
    }] : [])), [households, householdId]);
  const people = useMemo(() => [...localPeople, ...externalPeople.filter((person) => externalKeys.includes(keyOf(person)))],
    [localPeople, externalPeople, externalKeys]);
  const allPeople = useMemo(() => [...localPeople, ...externalPeople], [localPeople, externalPeople]);
  const labels = useMemo(() => new Map(allPeople.map((person) =>
    [keyOf(person), `${fullName(person)} — № ${person.account}, ${formatDate(person.member.birthday)}`])), [allPeople]);
  const candidates = externalPeople.filter((person) => !externalKeys.includes(keyOf(person)) &&
    `${fullName(person)} ${person.account}`.toLocaleLowerCase('uk-UA').includes(externalSearch.trim().toLocaleLowerCase('uk-UA')));

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    fetch('/api/families', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Не вдалося завантажити родинні зв’язки.');
        const result = await response.json();
        if (!Array.isArray(result.data)) throw new Error('Сервер повернув некоректний список сімей.');
        setFamilies(result.data);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setLoadError(reason instanceof Error ? reason.message : 'Не вдалося завантажити зв’язки.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);

  const edges = useMemo(() => {
    const visible = new Map(people.map((person) => [keyOf(person), person]));
    const result = new Map<string, Edge>();
    for (const family of families) {
      for (const child of family.children) {
        const childPerson = visible.get(keyOf(child));
        if (!childPerson) continue;
        for (const parentId of child.parentIds) {
          const parent = family.parents.find((item) => item.memberId === parentId);
          const parentPerson = parent && visible.get(keyOf(parent));
          if (parentPerson) result.set(`${keyOf(child)}>${keyOf(parentPerson)}`, { child: childPerson, parent: parentPerson });
        }
      }
    }
    return Array.from(result.values());
  }, [families, people]);

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const update = () => {
      const bounds = board.getBoundingClientRect();
      const next = edges.flatMap(({ child, parent }) => {
        const first = cardRefs.current.get(keyOf(child))?.getBoundingClientRect();
        const second = cardRefs.current.get(keyOf(parent))?.getBoundingClientRect();
        if (!first || !second) return [];
        const x1 = first.left + first.width / 2 - bounds.left;
        const y1 = first.top + first.height / 2 - bounds.top;
        const x2 = second.left + second.width / 2 - bounds.left;
        const y2 = second.top + second.height / 2 - bounds.top;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const path = Math.abs(dx) > Math.abs(dy)
          ? `M ${x1} ${y1} C ${x1 + dx / 3} ${y1 - 20}, ${x2 - dx / 3} ${y2 + 20}, ${x2} ${y2}`
          : `M ${x1} ${y1} C ${x1 - 20} ${y1 + dy / 3}, ${x2 + 20} ${y2 - dy / 3}, ${x2} ${y2}`;
        return [{ key: `${keyOf(child)}>${keyOf(parent)}`, path }];
      });
      setLines(next);
    };
    const frame = requestAnimationFrame(update);
    const observer = new ResizeObserver(update);
    observer.observe(board);
    cardRefs.current.forEach((card) => observer.observe(card));
    window.addEventListener('resize', update);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener('resize', update); };
  }, [edges, people]);

  const saveLink = async (child: BoardPerson, parent: BoardPerson, familyId: string | null) => {
    setSaving(true);
    onBusyChange?.(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/families/relationships', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          child: { householdId: child.householdId, memberId: child.memberId },
          parent: { householdId: parent.householdId, memberId: parent.memberId }, familyId,
        }),
      });
      if (!response.ok) {
        const result = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
        throw new Error(result?.error || 'Не вдалося зберегти зв’язок.');
      }
      const result = await response.json();
      if (!result.data?._id || !Array.isArray(result.data.parents) || !Array.isArray(result.data.children)) {
        throw new Error('Сервер повернув некоректний запис сім’ї.');
      }
      const saved: SavedFamily = result.data;
      setFamilies((current) => current.some((family) => family._id === saved._id)
        ? current.map((family) => family._id === saved._id ? saved : family) : [saved, ...current]);
      setPending(null);
      setChildChoice(null);
      setParentChoice('');
      setNotice(`Зв’язок збережено: ${fullName(child)} — дитина ${fullName(parent)}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не вдалося зберегти зв’язок.');
    } finally {
      setSaving(false);
      onBusyChange?.(false);
    }
  };

  const startLink = (child: BoardPerson, parent: BoardPerson) => {
    setError('');
    setNotice('');
    setPending(null);
    if (samePerson(child, parent)) {
      setError('Людина не може бути пов’язана сама із собою.');
      return;
    }
    const alreadyLinked = families.some((family) => family.parents.some((item) => samePerson(item, parent)) &&
      family.children.some((item) => samePerson(item, child) && item.parentIds.includes(parent.memberId)));
    if (alreadyLinked) {
      setNotice('Цей батьківський зв’язок уже існує.');
      return;
    }
    const relevant = families.filter((family) => {
      const childIsParent = family.parents.some((item) => samePerson(item, child));
      const parentInFamily = family.parents.some((item) => samePerson(item, parent));
      const childInFamily = family.children.some((item) => samePerson(item, child));
      return !childIsParent && (parentInFamily || (childInFamily && family.parents.length === 1));
    });
    const hasSingleParentFamily = families.some((family) => family.parents.length === 1 && samePerson(family.parents[0], parent));
    const choices: FamilyChoice[] = relevant.map((family) => ({
      id: family._id,
      label: `${family.parents.map((item) => labels.get(keyOf(item)) ?? 'Запис не знайдено').join(' / ')}${
        family.parents.some((item) => samePerson(item, parent)) ? '' : ` — додати ${fullName(parent)} як другого з батьків`}`,
    }));
    if (!hasSingleParentFamily) choices.push({ id: null, label: `Створити окрему сім’ю з ${fullName(parent)}` });
    if (relevant.length === 0 && !families.some((family) => family.children.some((item) => samePerson(item, child)))) {
      void saveLink(child, parent, null);
      return;
    }
    if (!choices.length) {
      setError('Немає доступної сім’ї для цього зв’язку. Перевірте наявні записи сімей.');
      return;
    }
    setFamilyChoice('');
    setPending({ child, parent, choices });
  };

  const onDrop = (event: DragEvent<HTMLLIElement>, parent: BoardPerson) => {
    event.preventDefault();
    const child = people.find((person) => keyOf(person) === event.dataTransfer.getData('text/plain'));
    draggedRef.current = '';
    setDragged('');
    if (child && !disabled && !saving && !loading && !loadError) startLink(child, parent);
  };

  return (
    <div className={styles.relationships}>
      <p className={styles.relationshipHint}>Перетягніть картку дитини на картку батька або матері чи скористайтеся кнопкою «Пов’язати».</p>
      {loading && <p role="status">Завантаження зв’язків...</p>}
      {loadError && <p className={styles.error} role="alert">{loadError} <button type="button" onClick={() => setReload((value) => value + 1)}>Повторити</button></p>}
      {notice && <p className={styles.relationshipNotice} role="status">{notice}</p>}
      {error && <p className={styles.error} role="alert">{error} <button type="button" onClick={() => {
        setPending(null); setChildChoice(null); setError(''); setReload((value) => value + 1);
      }}>Оновити зв’язки</button></p>}

      <details className={styles.externalPicker}>
        <summary>Додати картку з іншого господарства</summary>
        <label>Пошук за ПІБ або номером господарства
          <input type="search" value={externalSearch} onChange={(event) => { setExternalSearch(event.target.value); setExternalChoice(''); }} />
        </label>
        <label>Людина з іншого господарства
          <select value={externalChoice} onChange={(event) => setExternalChoice(event.target.value)}>
            <option value="">Оберіть людину</option>
            {candidates.map((person) => <option key={keyOf(person)} value={keyOf(person)}>{fullName(person)} — № {person.account}, {formatDate(person.member.birthday)}</option>)}
          </select>
        </label>
        <button type="button" disabled={!externalChoice || saving || disabled}
          onClick={() => { setExternalKeys((current) => [...current, externalChoice]); setExternalChoice(''); }}>
          Показати картку
        </button>
      </details>

      {childChoice && (
        <div className={styles.relationshipForm}>
          <strong>Дитина: {fullName(childChoice)}</strong>
          <label>Батько або мати
            <select value={parentChoice} disabled={saving} onChange={(event) => setParentChoice(event.target.value)}>
              <option value="">Оберіть людину</option>
              {people.filter((person) => !samePerson(person, childChoice)).map((person) => (
                <option key={keyOf(person)} value={keyOf(person)}>{fullName(person)} — № {person.account}, {formatDate(person.member.birthday)}</option>
              ))}
            </select>
          </label>
          <div className={styles.actions}>
            <button type="button" disabled={!parentChoice || saving || loading || Boolean(loadError)}
              onClick={() => { const parent = people.find((person) => keyOf(person) === parentChoice); if (parent) startLink(childChoice, parent); }}>
              Пов’язати
            </button>
            <button type="button" disabled={saving} onClick={() => { setChildChoice(null); setPending(null); setParentChoice(''); }}>Скасувати</button>
          </div>
        </div>
      )}
      {pending && (
        <div className={styles.relationshipForm}>
          <strong>Оберіть сім&apos;ю для зв&apos;язку</strong>
          <p>{fullName(pending.child)} — дитина {fullName(pending.parent)}</p>
          <label>Сім&apos;я
            <select value={familyChoice} disabled={saving} onChange={(event) => setFamilyChoice(event.target.value)}>
              <option value="">Оберіть сім&apos;ю</option>
              {pending.choices.map((choice) => <option key={choice.id ?? 'new'} value={choice.id ?? 'new'}>{choice.label}</option>)}
            </select>
          </label>
          <div className={styles.actions}>
            <button type="button" disabled={!familyChoice || saving}
              onClick={() => void saveLink(pending.child, pending.parent, familyChoice === 'new' ? null : familyChoice)}>
              Зберегти зв&apos;язок
            </button>
            <button type="button" disabled={saving} onClick={() => setPending(null)}>Скасувати</button>
          </div>
        </div>
      )}

      {members.some((member) => !member._id) && <p className={styles.error} role="alert">Деякі записи не мають ідентифікатора. Оновіть сторінку або перевірте дані.</p>}
      {people.length === 0 ? (members.length === 0 && <p className={styles.empty}>У господарстві поки немає записаних людей.</p>) : (
        <div className={styles.board} ref={boardRef}>
          <svg className={styles.lines} aria-hidden="true">
            {lines.map((line) => <path key={line.key} d={line.path} />)}
          </svg>
          <ul className={styles.list}>
            {people.map((person) => (
              <li key={keyOf(person)} className={`${styles.card} ${dragged === keyOf(person) ? styles.dragging : ''}`}
                ref={(element) => { if (element) cardRefs.current.set(keyOf(person), element); else cardRefs.current.delete(keyOf(person)); }}
                draggable={!disabled && !saving && !loading && !loadError}
                onDragStart={(event) => {
                  const key = keyOf(person);
                  event.dataTransfer.setData('text/plain', key);
                  event.dataTransfer.effectAllowed = 'link';
                  draggedRef.current = key;
                  setDragged(key);
                }}
                onDragEnd={() => { draggedRef.current = ''; setDragged(''); }}
                onDragOver={(event) => { if (draggedRef.current && draggedRef.current !== keyOf(person)) { event.preventDefault(); event.dataTransfer.dropEffect = 'link'; } }}
                onDrop={(event) => onDrop(event, person)}>
                <div className={styles.name}>
                  {fullName(person)}
                  {person.member.isOwner && <span className={styles.badge}>Власник</span>}
                  {!person.member.dateOfRegistration && <span className={styles.dischargeBadge}>Не зареєстровано</span>}
                  {person.member.dateOfDischarge && (
                    <span className={styles.dischargeBadge}>
                      {inputDate(person.member.dateOfDischarge) <= localToday() ? 'Знято з реєстрації' : 'Заплановано зняття'}
                    </span>
                  )}
                </div>
                {person.external && <p>Господарство № {person.account}</p>}
                <dl className={styles.dates}>
                  <div><dt>Дата народження</dt><dd>{formatDate(person.member.birthday)}</dd></div>
                  <div><dt>Реєстрація</dt><dd>{formatDate(person.member.dateOfRegistration)}</dd></div>
                  <div><dt>Зняття з реєстрації</dt><dd>{formatDate(person.member.dateOfDischarge)}</dd></div>
                </dl>
                <div className={styles.actions}>
                  <button type="button" disabled={disabled || saving || loading || Boolean(loadError)}
                    aria-label={`Пов’язати ${fullName(person)} з батьком або матір’ю`}
                    onClick={() => { setChildChoice(person); setParentChoice(''); setPending(null); setError(''); setNotice(''); }}>
                    Пов&apos;язати
                  </button>
                  {person.external ? (
                    <button type="button" disabled={disabled || saving}
                      onClick={() => {
                        setExternalKeys((current) => current.filter((key) => key !== keyOf(person)));
                        setPending(null);
                        setChildChoice(null);
                        setParentChoice('');
                      }}>
                      Прибрати картку
                    </button>
                  ) : (
                    <>
                      <button type="button" disabled={disabled || saving} onClick={() => onEdit(person.member)}>Редагувати</button>
                      <button type="button" disabled={disabled || saving} onClick={() => onDelete(person.member)}>Видалити</button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {members.some((member) => !member._id) && (
        <ul className={styles.list}>
          {members.filter((member) => !member._id).map((member, index) => (
            <li className={styles.card} key={index}>
              <div className={styles.name}>{member.surname} {member.name} {member.fatherName}</div>
              <dl className={styles.dates}>
                <div><dt>Дата народження</dt><dd>{formatDate(member.birthday)}</dd></div>
                <div><dt>Реєстрація</dt><dd>{formatDate(member.dateOfRegistration)}</dd></div>
                <div><dt>Зняття з реєстрації</dt><dd>{formatDate(member.dateOfDischarge)}</dd></div>
              </dl>
              <div className={styles.actions}>
                <button type="button" disabled>Редагувати</button>
                <button type="button" disabled>Видалити</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {edges.length > 0 && (
        <div className={styles.relationshipList}>
          <strong>Зв&apos;язки між показаними картками</strong>
          <ul>{edges.map(({ child, parent }) => <li key={`${keyOf(child)}>${keyOf(parent)}`}>{fullName(child)} — дитина {fullName(parent)}</li>)}</ul>
        </div>
      )}
      <p className={styles.relationshipHint}>Для зв&apos;язків між різними господарствами додайте потрібні картки на дошку. Редагувати сім&apos;ї можна в розділі «Сім&apos;ї та родинні зв&apos;язки».</p>
    </div>
  );
}
