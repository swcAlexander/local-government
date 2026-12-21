'use client';

import { FormEvent, Fragment, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import AddressFields, { Address, addressFromForm } from './AddressFields';
import MembersPanel, { Member } from './MembersPanel';
import styles from './page.module.scss';

type Household = {
  householdMembers?: Member[];
  _id: string;
  account: string;
  year: number;
  totalArea: number;
  livinSpace?: number;
  numberOfRooms?: number;
  address?: Partial<Address>;
};

const Household = () => {
  const { status } = useSession();
  const [households, setHouseholds] = useState<Household[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [savingAddress, setSavingAddress] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');

  const updateMembers = (id: string, members: Member[]) =>
    setHouseholds((current) =>
      current.map((item) => (item._id === id ? { ...item, householdMembers: members } : item)),
    );

  const saveAddress = async (event: FormEvent<HTMLFormElement>, id: string) => {
    event.preventDefault();
    const address = addressFromForm(new FormData(event.currentTarget));
    setError('');
    setSavingAddress(true);
    try {
      const response = await fetch(`/api/objects/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address }),
      });
      if (!response.ok) throw new Error('Не вдалося зберегти адресу. Спробуйте ще раз.');
      setHouseholds((current) =>
        current.map((item) => item._id === id ? { ...item, address } : item),
      );
      setAddressId(null);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Сталася помилка.');
    } finally {
      setSavingAddress(false);
    }
  };

  const deleteHousehold = async (household: Household) => {
    if (!window.confirm(`Видалити господарство № ${household.account} разом із записами про мешканців?`)) return;
    setError('');
    setDeletingId(household._id);
    try {
      const response = await fetch(`/api/objects?id=${encodeURIComponent(household._id)}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error('Не вдалося видалити господарство. Спробуйте ще раз.');
      setHouseholds((current) => current.filter((item) => item._id !== household._id));
      setOpenId((current) => current === household._id ? null : current);
      setAddressId((current) => current === household._id ? null : current);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Сталася помилка.');
    } finally {
      setDeletingId(null);
    }
  };

  useEffect(() => {
    if (status !== 'authenticated') return;

    setIsLoading(true);
    setLoadError('');
    fetch('/api/objects')
      .then(async (response) => {
        if (!response.ok) throw new Error('Не вдалося завантажити господарства.');
        const result = await response.json();
        setHouseholds(result.data || []);
      })
      .catch(() => setLoadError('Не вдалося завантажити господарства. Оновіть сторінку.'))
      .finally(() => setIsLoading(false));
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
          <a href="./household/addHouseBlock" className={styles.blockButton}>
            Додати господарство
          </a>
          {error && <p className={styles.error} role="alert">{error}</p>}
          {isLoading ? (
            <p>Завантаження господарств...</p>
          ) : loadError ? (
            <p className={styles.error} role="alert">{loadError}</p>
          ) : (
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
                  {households.length === 0 ? (
                    <tr>
                      <td colSpan={8}>Поки немає господарств.</td>
                    </tr>
                  ) : (
                    households.map((household) => {
                      const members = household.householdMembers ?? [];
                      const isOpen = openId === household._id;
                      const address = household.address;
                      const addressText = [address?.settlement, address?.street, address?.houseNumber]
                        .filter(Boolean).join(', ');
                      return (
                        <Fragment key={household._id}>
                          <tr>
                            <td>{household.account}</td>
                            <td>
                              <div className={styles.addressSummary}>
                                <span>{addressText || 'Адресу не вказано'}</span>
                                <button
                                  type="button"
                                  className={styles.membersButton}
                                  aria-label={`Редагувати адресу господарства ${household.account}`}
                                  aria-expanded={addressId === household._id}
                                  disabled={savingAddress || Boolean(deletingId)}
                                  onClick={() => {
                                    setError('');
                                    setAddressId(addressId === household._id ? null : household._id);
                                  }}
                                >
                                  {addressId === household._id ? 'Скасувати' : 'Редагувати'}
                                </button>
                              </div>
                            </td>
                            <td>{household.year}</td>
                            <td>{household.totalArea}</td>
                            <td>{household.livinSpace ?? '-'}</td>
                            <td>{household.numberOfRooms ?? '-'}</td>
                            <td>
                              <button
                                type="button"
                                className={styles.membersButton}
                                onClick={() => setOpenId(isOpen ? null : household._id)}
                              >
                                Люди ({members.length})
                              </button>
                            </td>
                            <td>
                              <button
                                type="button"
                                className={styles.membersButton}
                                aria-label={`Видалити господарство ${household.account}`}
                                disabled={savingAddress || Boolean(deletingId)}
                                onClick={() => deleteHousehold(household)}
                              >
                                {deletingId === household._id ? 'Видаляємо...' : 'Видалити'}
                              </button>
                            </td>
                          </tr>
                          {addressId === household._id && (
                            <tr>
                              <td colSpan={8} className={styles.membersCell}>
                                <form
                                  key={household._id}
                                  className={styles.addressEditor}
                                  onSubmit={(event) => saveAddress(event, household._id)}
                                >
                                  <h3>Адреса господарства № {household.account}</h3>
                                  <AddressFields address={address} />
                                  <button type="submit" className={styles.saveButton} disabled={savingAddress || Boolean(deletingId)}>
                                    {savingAddress ? 'Зберігаємо...' : 'Зберегти адресу'}
                                  </button>
                                </form>
                              </td>
                            </tr>
                          )}
                          {isOpen && (
                            <tr>
                              <td colSpan={8} className={styles.membersCell}>
                                <MembersPanel
                                  householdId={household._id}
                                  members={members}
                                  onChange={(updated) => updateMembers(household._id, updated)}
                                />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </main>
  );
};

export default Household;