'use client';

import { FormEvent, useState } from 'react';
import AddressFields, { addressFromForm } from './AddressFields';
import type { Household } from './household';
import styles from './addHouseBlock/styles.module.scss';

type Props = {
  household?: Household;
  onSaved: (household: Household) => void;
  onBusyChange?: (busy: boolean) => void;
};

const groundFields = [
  { name: 'residentialBuildingMaintenance', label: 'ОЖБ' },
  { name: 'personalFarm', label: 'ОСГ' },
  { name: 'shareOfArableLand', label: 'Пай рілля' },
  { name: 'shareOfHayfield', label: 'Пай сінокіс' },
  { name: 'rentOfArableLand', label: 'Оренда рілля' },
  { name: 'rentOfHayfield', label: 'Оренда сінокіс' },
  { name: 'useingOfArableLand', label: 'Користування рілля' },
  { name: 'useingOfHayfield', label: 'Користування сінокіс' },
] as const;

const optionalNumber = (form: FormData, name: string) => {
  const value = String(form.get(name) ?? '');
  return value === '' ? null : Number(value);
};

const HouseholdForm = ({ household, onSaved, onBusyChange }: Props) => {
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    onBusyChange?.(true);

    const form = new FormData(event.currentTarget);
    const ground = {
      residentialBuildingMaintenance: optionalNumber(form, 'residentialBuildingMaintenance') ?? 0,
      personalFarm: optionalNumber(form, 'personalFarm') ?? 0,
      shareOfArableLand: optionalNumber(form, 'shareOfArableLand') ?? 0,
      shareOfHayfield: optionalNumber(form, 'shareOfHayfield') ?? 0,
      rentOfArableLand: optionalNumber(form, 'rentOfArableLand') ?? 0,
      rentOfHayfield: optionalNumber(form, 'rentOfHayfield') ?? 0,
      useingOfArableLand: optionalNumber(form, 'useingOfArableLand') ?? 0,
      useingOfHayfield: optionalNumber(form, 'useingOfHayfield') ?? 0,
    };
    const payload = {
      account: String(form.get('account') ?? '').trim(),
      year: Number(form.get('year')),
      totalArea: Number(form.get('totalArea')),
      livinSpace: optionalNumber(form, 'livinSpace'),
      numberOfRooms: optionalNumber(form, 'numberOfRooms'),
      empty: form.get('empty') === 'on',
      address: addressFromForm(form),
      ground,
      ...(!household && { householdMembers: [] }),
    };

    try {
      const response = await fetch(household ? `/api/objects/${household._id}` : '/api/objects', {
        method: household ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error('Не вдалося зберегти господарство. Спробуйте ще раз.');
      const result = await response.json();
      if (!result.data?._id) {
        throw new Error('Сервер повернув некоректну відповідь. Оновіть сторінку.');
      }
      onSaved(result.data);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Сталася помилка.');
    } finally {
      setIsSubmitting(false);
      onBusyChange?.(false);
    }
  };

  return (
    <form className={styles.addForm} onSubmit={handleSubmit}>
      <h1>{household ? 'Редагувати господарство' : 'Додати господарство'}</h1>
      <div className={styles.fieldGroup}>
        <label className={styles.field}>
          <span>№ об&apos;єкта</span>
          <input name="account" type="text" placeholder="№ об'єкта" defaultValue={household?.account ?? ''} required />
        </label>
        <label className={styles.field}>
          <span>Рік побудови</span>
          <input name="year" type="number" placeholder="Рік побудови" defaultValue={household?.year ?? ''} required />
        </label>
        <label className={styles.field}>
          <span>Загальна площа</span>
          <input name="totalArea" type="number" min="0" step="0.01" placeholder="Загальна площа" defaultValue={household?.totalArea ?? ''} required />
        </label>
        <label className={styles.field}>
          <span>Житлова площа</span>
          <input name="livinSpace" type="number" min="0" step="0.01" placeholder="Житлова площа" defaultValue={household?.livinSpace ?? ''} />
        </label>
        <label className={styles.field}>
          <span>Кількість кімнат</span>
          <input name="numberOfRooms" type="number" min="0" placeholder="Кількість кімнат" defaultValue={household?.numberOfRooms ?? ''} />
        </label>
      </div>
      <label>
        <input name="empty" type="checkbox" defaultChecked={household?.empty ?? false} />
        Об&apos;єкт пустує
      </label>

      <h2>Адреса</h2>
      <AddressFields address={household?.address} />

      <h2>Земля</h2>
      <div className={styles.fieldGroup}>
        {groundFields.map(({ name, label }) => (
          <label key={name} className={styles.field}>
            <span>{label}</span>
            <input name={name} type="number" min="0" step="0.0001" placeholder={label} defaultValue={household?.ground?.[name] ?? ''} />
          </label>
        ))}
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}
      <button type="submit" disabled={isSubmitting}>
        {isSubmitting ? 'Зберігаємо...' : household ? 'Зберегти зміни' : 'Додати'}
      </button>
    </form>
  );
};

export default HouseholdForm;
