'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import type { StatisticsResult } from '@/libs/householdStatistics';
import type { FamilyStatistics, FamilySummary } from '@/libs/familyStatistics';
import BackLink from '../BackLink';
import styles from './page.module.scss';

const landFields = [
  ['residentialBuildingMaintenance', 'ОЖБ'],
  ['personalFarm', 'ОСГ'],
  ['shareOfArableLand', 'Пай рілля'],
  ['shareOfHayfield', 'Пай сінокіс'],
  ['useingOfArableLand', 'У користуванні рілля'],
  ['useingOfHayfield', 'У користуванні сінокіс'],
  ['rentOfArableLand', 'Оренда рілля'],
  ['rentOfHayfield', 'Оренда сінокіс'],
] as const;

const hectares = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const displayDate = (date: string) => date.split('-').reverse().join('.');
type PageData = StatisticsResult & { families: FamilyStatistics };

const FamilyList = ({ families }: { families: FamilySummary[] }) => families.length === 0
  ? <p>За вибраними умовами записів немає.</p>
  : <ul className={styles.familyList}>
      {families.map((family) => (
        <li className={styles.family} key={family.id}>
          {family.parents.map((parent, index) => (
            <p key={index}><strong>{parent.name}</strong> — господарство № {parent.account}, {parent.address};
              {' '}{parent.registered ? 'зареєстровано' : 'не зареєстровано'}; неповнолітніх дітей у цій сім&apos;ї: {parent.childrenCount}.
            </p>
          ))}
          {family.children.length > 0 && (
            <p>Діти до 18 років: {family.children.map((child) =>
              `${child.name} (${displayDate(child.birthday)}, № ${child.account})`).join('; ')}.</p>
          )}
        </li>
      ))}
    </ul>;

const HouseholdStatistics = () => {
  const { status: sessionStatus, data: session } = useSession();
  const status = sessionStatus === 'authenticated' && !session?.user?.id ? 'unauthenticated' : sessionStatus;
  const [settlement, setSettlement] = useState('');
  const [street, setStreet] = useState('');
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<PageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (status === 'unauthenticated') {
      setData(null);
      setError('');
      return;
    }
    if (status !== 'authenticated') return;

    const controller = new AbortController();
    const params = new URLSearchParams({ settlement, street });
    setLoading(true);
    setError('');
    fetch(`/api/objects/statistics?${params}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) {
          if (response.status === 422) {
            const result = await response.json();
            throw new Error(result.error || 'Некоректні дані для розрахунку.');
          }
          throw new Error('Не вдалося завантажити статистику. Спробуйте ще раз.');
        }
        const result = await response.json();
        if (!result.data || !Array.isArray(result.data.age80Plus) ||
            !Array.isArray(result.data.settlements) || !Array.isArray(result.data.streets) ||
            !Array.isArray(result.data.families?.largeFamilies) ||
            !Array.isArray(result.data.families?.oneRegisteredParent)) {
          throw new Error('Сервер повернув некоректну відповідь.');
        }
        setData(result.data);
      })
      .catch((fetchError) => {
        if (!controller.signal.aborted) {
          setError(fetchError instanceof Error ? fetchError.message : 'Не вдалося завантажити статистику.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [status, settlement, street, revision]);

  return (
    <main className={styles.main}>
      <BackLink />
      <h1>Статистика господарств</h1>
      <p className={styles.intro}>Підрахунок за господарствами вашого облікового запису.</p>

      {status === 'loading' && <p>Завантаження...</p>}
      {status === 'unauthenticated' && <p>Увійдіть або зареєструйтесь, щоб переглядати статистику.</p>}
      {status === 'authenticated' && (
        <>
          <section className={styles.filters} aria-label="Фільтри статистики">
            <label>
              Населений пункт
              <select value={settlement} disabled={loading} onChange={(event) => {
                setLoading(true);
                setSettlement(event.target.value);
                setStreet('');
              }}>
                <option value="">Усі населені пункти</option>
                {data?.settlements.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label>
              Вулиця
              <select value={street} disabled={loading} onChange={(event) => {
                setLoading(true);
                setStreet(event.target.value);
              }}>
                <option value="">Усі вулиці</option>
                {data?.streets.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => { setLoading(true); setRevision((value) => value + 1); }} disabled={loading}>
              Оновити
            </button>
          </section>

          {loading && <p role="status">Обчислення статистики...</p>}
          {!loading && error && <p className={styles.error} role="alert">{error}</p>}
          {!loading && !error && data && (
            <>
              <p className={styles.asOf}>Станом на {displayDate(data.asOf)} за київським часом.</p>
              {(data.missingSettlementCount > 0 || data.missingStreetCount > 0 || data.missingLandValues > 0 || data.invalidPeople > 0 || data.families.invalidFamilies > 0) && (
                <div className={styles.notice} role="status">
                  <strong>Дані потребують перевірки:</strong>
                  <ul>
                    {data.missingSettlementCount > 0 && <li>Без населеного пункту серед усіх господарств: {data.missingSettlementCount}.</li>}
                    {data.missingStreetCount > 0 && <li>Без вулиці {settlement ? 'у вибраному населеному пункті' : 'серед усіх господарств'}: {data.missingStreetCount}.</li>}
                    {data.missingLandValues > 0 && <li>Не вказано значень площі землі: {data.missingLandValues}.</li>}
                    {data.invalidPeople > 0 && <li>Записів про людей із некоректними даними: {data.invalidPeople}; їх не враховано.</li>}
                    {data.families.invalidFamilies > 0 && <li>Записів сімей із відсутніми або некоректними даними серед усіх сімей: {data.families.invalidFamilies}; їх не враховано.</li>}
                  </ul>
                </div>
              )}
              <section className={styles.section}>
                <h2>Господарства та люди</h2>
                <div className={styles.cards}>
                  <div className={styles.card}><span>Господарств</span><strong>{data.householdCount}</strong></div>
                  <div className={styles.card}><span>Зареєстрованих людей</span><strong>{data.registeredCount}</strong></div>
                  <div className={styles.card}><span>Дітей до 18 років</span><strong>{data.childrenCount}</strong></div>
                  <div className={styles.card}><span>Людей 80+</span><strong>{data.age80Plus.length}</strong></div>
                  <div className={styles.card}><span>Багатодітних сімей</span><strong>{data.families.largeFamilies.length}</strong></div>
                </div>
                <p className={styles.note}>У вікових показниках враховано лише зареєстрованих людей. Кожен запис мешканця рахується окремо; дублікати автоматично не об&apos;єднуються.</p>
              </section>

              <section className={styles.section}>
                <h2>Багатодітні сім&apos;ї</h2>
                <p className={styles.note}>У цій сім&apos;ї хоча б один із батьків пов&apos;язаний із трьома неповнолітніми дітьми; щонайменше один із записаних батьків зареєстрований за вибраною адресою. Реєстрація дітей не впливає на підрахунок.</p>
                <FamilyList families={data.families.largeFamilies} />
              </section>

              <section className={styles.section}>
                <h2>Сім&apos;ї, у яких у населеному пункті зареєстрований лише один із записаних батьків</h2>
                <p className={styles.note}>За наявними записами; відсутність другого з батьків у списку не означає, що сім&apos;я неповна. Якщо населений пункт не вибрано, враховуються всі господарства облікового запису.</p>
                <FamilyList families={data.families.oneRegisteredParent} />
              </section>

              <section className={styles.section}>
                <h2>Земля, га</h2>
                <div className={styles.landGrid}>
                  {landFields.map(([name, title]) => (
                    <div className={styles.landItem} key={name}><span>{title}</span><strong>{hectares.format(data.land[name])}</strong></div>
                  ))}
                </div>
                <div className={styles.total}><span>Сума зазначених категорій без оренди</span><strong>{hectares.format(data.land.totalWithoutRent)} га</strong></div>
                <p className={styles.note}>ОЖБ + ОСГ + обидва види паю та користування. Одна ділянка може бути врахована більше одного разу, якщо записана в кількох категоріях.</p>
                <p className={styles.note}>Раніше незаповнені поля могли зберігатися як нулі, тому їх неможливо відрізнити від справжніх нульових значень.</p>
              </section>

              <section className={styles.section}>
                <h2>Зареєстровані люди 80+</h2>
                {data.age80Plus.length === 0 ? <p>За вибраними умовами записів немає.</p> : (
                  <div className={styles.tableWrap}>
                    <table>
                      <thead><tr><th>ПІБ</th><th>Дата народження</th><th>№ об&apos;єкта</th><th>Адреса</th></tr></thead>
                      <tbody>
                        {data.age80Plus.map((person, index) => (
                          <tr key={`${person.account}-${person.name}-${person.birthday}-${index}`}>
                            <td>{person.name}</td><td>{displayDate(person.birthday)}</td><td>{person.account}</td>
                            <td>{[person.address.settlement, person.address.street, person.address.houseNumber].filter(Boolean).join(', ') || 'Не вказано'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}
    </main>
  );
};

export default HouseholdStatistics;
