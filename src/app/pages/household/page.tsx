'use client';

import { Fragment, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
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
};

const Household = () => {
  const { status } = useSession();
  const [households, setHouseholds] = useState<Household[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const updateMembers = (id: string, members: Member[]) =>
    setHouseholds((current) =>
      current.map((item) => (item._id === id ? { ...item, householdMembers: members } : item)),
    );

  useEffect(() => {
    if (status !== 'authenticated') return;

    setIsLoading(true);
    fetch('/api/objects')
      .then(async (response) => {
        if (!response.ok) throw new Error('Не вдалося завантажити господарства.');
        const result = await response.json();
        setHouseholds(result.data || []);
      })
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
          {isLoading ? (
            <p>Завантаження господарств...</p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>№ об&apos;єкта</th>
                    <th>Рік побудови</th>
                    <th>Загальна площа</th>
                    <th>Житлова площа</th>
                    <th>Кімнат</th>
                    <th>Мешканці</th>
                  </tr>
                </thead>
                <tbody>
                  {households.length === 0 ? (
                    <tr>
                      <td colSpan={6}>Поки немає господарств.</td>
                    </tr>
                  ) : (
                    households.map((household) => {
                      const members = household.householdMembers ?? [];
                      const isOpen = openId === household._id;
                      return (
                        <Fragment key={household._id}>
                          <tr>
                            <td>{household.account}</td>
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
                          </tr>
                          {isOpen && (
                            <tr>
                              <td colSpan={6} className={styles.membersCell}>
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