'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import AddressFields, { addressFromForm } from '../AddressFields';
import styles from './styles.module.scss';

const AddHouseBlock = () => {
  const router = useRouter();
  const { status } = useSession();
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);

    const form = new FormData(event.currentTarget);
    const payload = {
      account: String(form.get('account') || ''),
      year: Number(form.get('year')),
      totalArea: Number(form.get('totalArea')),
      livinSpace: Number(form.get('livinSpace')) || undefined,
      numberOfRooms: Number(form.get('numberOfRooms')) || undefined,
      empty: form.get('empty') === 'on',
      address: addressFromForm(form),
      ground: {
        residentialBuildingMaintenance: Number(form.get('residentialBuildingMaintenance')) || 0,
        personalFarm: Number(form.get('personalFarm')) || 0,
        shareOfArableLand: Number(form.get('shareOfArableLand')) || 0,
        shareOfHayfield: Number(form.get('shareOfHayfield')) || 0,
        rentOfArableLand: Number(form.get('rentOfArableLand')) || 0,
        rentOfHayfield: Number(form.get('rentOfHayfield')) || 0,
        useingOfArableLand: Number(form.get('useingOfArableLand')) || 0,
        useingOfHayfield: Number(form.get('useingOfHayfield')) || 0,
      },
      householdMembers: [],
    };

    try {
      const response = await fetch('/api/objects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error('Не вдалося додати господарство.');
      router.push('/pages/household');
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Сталася помилка.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (status === 'loading') return <main className={styles.addForm}>Завантаження...</main>;
  if (status === 'unauthenticated') {
    return (
      <main className={styles.addForm}>
        Увійдіть або зареєструйтесь для додавання господарства.
      </main>
    );
  }

  return (
    <main>
      <form className={styles.addForm} onSubmit={handleSubmit}>
        <h1>Додати господарство</h1>
        <input name="account" type="text" placeholder="№ об'єкта" required />
        <input name="year" type="number" placeholder="Рік побудови" required />
        <input name="totalArea" type="number" min="0" step="0.01" placeholder="Загальна площа" required />
        <input name="livinSpace" type="number" min="0" step="0.01" placeholder="Житлова площа" />
        <input name="numberOfRooms" type="number" min="0" placeholder="Кількість кімнат" />
        <label>
          <input name="empty" type="checkbox" />
          Об&apos;єкт пустує
        </label>

        <h2>Адреса</h2>
        <AddressFields />

        <h2>Земля</h2>
        <input name="residentialBuildingMaintenance" type="number" min="0" step="0.0001" placeholder="ОЖБ" />
        <input name="personalFarm" type="number" min="0" step="0.0001" placeholder="ОСГ" />
        <input name="shareOfArableLand" type="number" min="0" step="0.0001" placeholder="Пай рілля" />
        <input name="shareOfHayfield" type="number" min="0" step="0.0001" placeholder="Пай сінокіс" />
        <input name="rentOfArableLand" type="number" min="0" step="0.0001" placeholder="Оренда рілля" />
        <input name="rentOfHayfield" type="number" min="0" step="0.0001" placeholder="Оренда сінокіс" />
        <input name="useingOfArableLand" type="number" min="0" step="0.0001" placeholder="Користування рілля" />
        <input name="useingOfHayfield" type="number" min="0" step="0.0001" placeholder="Користування сінокіс" />

        {error && <p className={styles.error}>{error}</p>}
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Додаємо...' : 'Додати'}
        </button>
      </form>
    </main>
  );
};

export default AddHouseBlock;