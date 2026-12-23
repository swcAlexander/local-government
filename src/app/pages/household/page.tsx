'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import HouseholdForm from './HouseholdForm';
import MembersPanel, { Member } from './MembersPanel';
import Modal from './Modal';
import { compareHouseholds, Household, HouseholdSearchScope, normalizeHouseholdSearch, searchHouseholds } from './household';
import styles from './page.module.scss';

type ActiveModal =
  | { type: 'new' }
  | { type: 'edit' | 'members'; id: string }
  | null;

const HouseholdPage = () => {
  const { status: sessionStatus, data: session } = useSession();
  const status = sessionStatus === 'authenticated' && !session?.user?.id ? 'unauthenticated' : sessionStatus;
  const [households, setHouseholds] = useState<Household[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [searchScope, setSearchScope] = useState<HouseholdSearchScope>('all');
  const sortedHouseholds = useMemo(() => [...households].sort(compareHouseholds), [households]);
  const hasSearch = Boolean(normalizeHouseholdSearch(search));
  const searchResults = useMemo(() => searchHouseholds(sortedHouseholds, search, searchScope), [sortedHouseholds, search, searchScope]);
  const matchedPeople = useMemo(() => searchResults.flatMap(({ household, matchedMembers }) =>
    matchedMembers.map((member) => ({ household, member }))), [searchResults]);
  const selected = modal && modal.type !== 'new'
    ? households.find((item) => item._id === modal.id)
    : undefined;

  const updateMembers = (id: string, members: Member[]) =>
    setHouseholds((current) =>
      current.map((item) => (item._id === id ? { ...item, householdMembers: members } : item)),
    );

  const handleSaved = (saved: Household) => {
    setHouseholds((current) =>
      current.some((item) => item._id === saved._id)
        ? current.map((item) => item._id === saved._id ? saved : item)
        : [...current, saved],
    );
    setModal(null);
  };

  const deleteHousehold = async (household: Household) => {
    if (!window.confirm(`Видалити господарство № ${household.account} разом із записами про мешканців?`)) return;
    setError('');
    setDeletingId(household._id);
    try {
      const response = await fetch(`/api/objects?id=${encodeURIComponent(household._id)}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        if (response.status === 409) {
          const result = await response.json();
          throw new Error(result.error || 'Спочатку видаліть родинні зв’язки людей цього господарства.');
        }
        throw new Error('Не вдалося видалити господарство. Спробуйте ще раз.');
      }
      setHouseholds((current) => current.filter((item) => item._id !== household._id));
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Сталася помилка.');
    } finally {
      setDeletingId(null);
    }
  };

  useEffect(() => {
    if (status === 'unauthenticated') {
      setHouseholds([]);
      setModal(null);
      setModalBusy(false);
      setError('');
      setIsLoading(true);
      setSearch('');
      setSearchScope('all');
      return;
    }
    if (status !== 'authenticated') return;

    const controller = new AbortController();
    setIsLoading(true);
    setLoadError('');
    fetch('/api/objects', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Не вдалося завантажити господарства.');
        const result = await response.json();
        if (!Array.isArray(result.data)) throw new Error('Некоректна відповідь сервера.');
        setHouseholds(result.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError('Не вдалося завантажити господарства. Оновіть сторінку.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [status]);

  return (
    <main className={styles.mainpage}>
      <h1>Погосподарська книга</h1>

      {status === 'loading' && <p>Завантаження...</p>}
      {status === 'unauthenticated' && (
        <div className={styles.authNotice}>
          <p>Увійдіть або зареєструйтесь, щоб переглядати і додавати господарства.</p>
        </div>
      )}
      {status === 'authenticated' && (
        <>
          <div className={styles.actions}>
            <button type="button" className={styles.blockButton} aria-haspopup="dialog" disabled={isLoading || Boolean(loadError)}
              onClick={() => setModal({ type: 'new' })}>
              Додати господарство
            </button>
            <Link href="/pages/household/families" className={styles.blockButton}>Сім&apos;ї та родинні зв&apos;язки</Link>
            <Link href="/pages/household/statistics" className={`${styles.blockButton} ${styles.statistics}`}>Статистика</Link>
          </div>
          <div className={styles.search}>
            <label htmlFor="household-search">Пошук господарств і людей</label>
            <div className={styles.searchControls}>
              <input id="household-search" type="search" value={search}
                placeholder="Номер, адреса, рік, ПІБ та інші дані"
                disabled={isLoading || Boolean(loadError)}
                onChange={(event) => setSearch(event.target.value)} />
              <select aria-label="Шукати за" value={searchScope} disabled={isLoading || Boolean(loadError)}
                onChange={(event) => setSearchScope(event.target.value as HouseholdSearchScope)}>
                <option value="all">Усі дані</option>
                <option value="account">Номер об&apos;єкта</option>
                <option value="year">Рік побудови</option>
                <option value="address">Адреса</option>
                <option value="building">Дані будинку</option>
                <option value="land">Земля</option>
                <option value="people">Дані людини</option>
              </select>
              {search && <button type="button" onClick={() => setSearch('')}>Очистити</button>}
            </div>
            {hasSearch && !isLoading && !loadError && (
              <p role="status">Знайдено господарств: {searchResults.length}; записів про людей: {matchedPeople.length}.</p>
            )}
          </div>
          {error && <p className={styles.error} role="alert">{error}</p>}
          {isLoading ? (
            <p>Завантаження господарств...</p>
          ) : loadError ? (
            <p className={styles.error} role="alert">{loadError}</p>
          ) : (
            <>
            {matchedPeople.length > 0 && (
              <section className={styles.peopleResults} aria-label="Знайдені люди">
                <h2>Знайдені люди</h2>
                <ul>
                  {matchedPeople.map(({ household, member }, index) => {
                    const name = [member.surname, member.name, member.fatherName].filter(Boolean).join(' ');
                    const address = [household.address?.settlement, household.address?.street, household.address?.houseNumber]
                      .filter(Boolean).join(', ');
                    return (
                      <li key={`${household._id}-${member._id ?? index}`}>
                        <button type="button" disabled={Boolean(deletingId)} aria-haspopup="dialog"
                          aria-label={`${name}: переглянути мешканців господарства ${household.account}`}
                          onClick={() => setModal({ type: 'members', id: household._id })}>
                          {name}
                        </button>
                        <span>№ {household.account}{address ? ` · ${address}` : ''}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>№ об&apos;єкта</th>
                    <th>Адреса</th>
                    <th>Рік побудови</th>
                    <th>Загальна площа</th>
                    <th>Житлова площа</th>
                    <th>Кімнат</th>
                    <th>Мешканці</th>
                    <th>Дії</th>
                  </tr>
                </thead>
                <tbody>
                  {searchResults.length === 0 ? (
                    <tr><td colSpan={8}>{hasSearch ? 'За вашим запитом нічого не знайдено.' : 'Поки немає господарств.'}</td></tr>
                  ) : searchResults.map(({ household }) => {
                    const address = household.address;
                    const addressText = [address?.settlement, address?.street, address?.houseNumber]
                      .filter(Boolean).join(', ');
                    const openEditor = () => {
                      if (!deletingId) setModal({ type: 'edit', id: household._id });
                    };
                    return (
                      <tr
                        key={household._id}
                        className={styles.householdRow}
                        tabIndex={0}
                        title="Натисніть, щоб редагувати господарство"
                        onClick={openEditor}
                        onKeyDown={(event) => {
                          if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                            event.preventDefault();
                            openEditor();
                          }
                        }}
                      >
                        <td>
                          <button
                            type="button"
                            className={styles.accountButton}
                            aria-label={`Редагувати господарство ${household.account}`}
                            aria-haspopup="dialog"
                            disabled={Boolean(deletingId)}
                            onClick={(event) => { event.stopPropagation(); openEditor(); }}
                          >
                            {household.account}
                          </button>
                        </td>
                        <td>{addressText || 'Адресу не вказано'}</td>
                        <td>{household.year}</td>
                        <td>{household.totalArea}</td>
                        <td>{household.livinSpace ?? '-'}</td>
                        <td>{household.numberOfRooms ?? '-'}</td>
                        <td>
                          <button
                            type="button"
                            className={styles.membersButton}
                            aria-haspopup="dialog"
                            disabled={Boolean(deletingId)}
                            onClick={(event) => {
                              event.stopPropagation();
                              setModal({ type: 'members', id: household._id });
                            }}
                          >
                            Люди ({household.householdMembers?.length ?? 0})
                          </button>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={styles.membersButton}
                            aria-label={`Видалити господарство ${household.account}`}
                            disabled={Boolean(deletingId)}
                            onClick={(event) => { event.stopPropagation(); deleteHousehold(household); }}
                          >
                            {deletingId === household._id ? 'Видаляємо...' : 'Видалити'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}

          {(modal?.type === 'new' || (modal?.type === 'edit' && selected)) && (
            <Modal title={modal.type === 'new' ? 'Додати господарство' : 'Редагувати господарство'}
              busy={modalBusy} onClose={() => setModal(null)}>
              <HouseholdForm household={selected} onSaved={handleSaved} onBusyChange={setModalBusy} />
            </Modal>
          )}
          {modal?.type === 'members' && selected && (
            <Modal title={`Мешканці господарства ${selected.account}`} busy={modalBusy} onClose={() => setModal(null)}>
              <MembersPanel householdId={selected._id} members={selected.householdMembers ?? []} households={households}
                onChange={(members) => updateMembers(selected._id, members)} onBusyChange={setModalBusy} />
            </Modal>
          )}
        </>
      )}
    </main>
  );
};

export default HouseholdPage;
