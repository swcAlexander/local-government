'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import styles from './members.module.scss';

export type Member = {
  _id?: string;
  surname: string;
  name: string;
  fatherName: string;
  birthday: string;
  dateOfRegistration?: string | null;
  dateOfDischarge?: string | null;
  isOwner?: boolean;
};

type Props = {
  householdId: string;
  members: Member[];
  onChange: (members: Member[]) => void;
  onBusyChange?: (busy: boolean) => void;
};

const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString('uk-UA') : '—';

const inputDate = (value?: string | null) => value?.slice(0, 10) ?? '';

const localToday = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
};

const MembersPanel = ({ householdId, members, onChange, onBusyChange }: Props) => {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (isFormOpen) formRef.current?.querySelector('input')?.focus();
  }, [isFormOpen, editingMember]);

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingMember(null);
    setError('');
  };

  const updateFromResponse = async (response: Response) => {
    if (!response.ok) {
      if (response.status === 409) {
        const result = await response.json();
        throw new Error(result.error || 'Спочатку видаліть родинні зв’язки цієї людини.');
      }
      throw new Error('Не вдалося зберегти зміни. Перевірте дати та спробуйте ще раз.');
    }
    const result = await response.json();
    if (!Array.isArray(result.data?.householdMembers)) {
      throw new Error('Сервер повернув некоректну відповідь. Оновіть сторінку.');
    }
    onChange(result.data.householdMembers);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    onBusyChange?.(true);

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = {
      surname: String(form.get('surname') || ''),
      name: String(form.get('name') || ''),
      fatherName: String(form.get('fatherName') || ''),
      birthday: String(form.get('birthday') || ''),
      dateOfRegistration: String(form.get('dateOfRegistration') || ''),
      dateOfDischarge: String(form.get('dateOfDischarge') || ''),
      isOwner: form.get('isOwner') === 'on',
    };

    try {
      const url = editingMember
        ? `/api/objects/${householdId}/members/${editingMember._id}`
        : `/api/objects/${householdId}/members`;
      const response = await fetch(url, {
        method: editingMember ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      await updateFromResponse(response);
      formElement.reset();
      closeForm();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Сталася помилка.');
    } finally {
      setIsSubmitting(false);
      onBusyChange?.(false);
    }
  };

  const handleDelete = async (member: Member) => {
    if (!member._id) {
      setError('Не вдалося визначити запис. Оновіть сторінку.');
      return;
    }
    if (!window.confirm(`Видалити запис про ${member.surname} ${member.name}?`)) return;
    setError('');
    setIsSubmitting(true);
    onBusyChange?.(true);
    try {
      const response = await fetch(`/api/objects/${householdId}/members/${member._id}`, {
        method: 'DELETE',
      });
      await updateFromResponse(response);
      if (editingMember?._id === member._id) closeForm();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Сталася помилка.');
    } finally {
      setIsSubmitting(false);
      onBusyChange?.(false);
    }
  };

  return (
    <div className={styles.panel}>
      {!isFormOpen && <div className={styles.header}>
        <h3>Мешканці господарства</h3>
        <button
          type="button"
          className={styles.toggle}
          disabled={isSubmitting}
          onClick={() => {
            setEditingMember(null);
            setError('');
            setIsFormOpen(true);
          }}
        >
          + Додати людину
        </button>
      </div>}

      {!isFormOpen && (members.length === 0 ? (
        <p className={styles.empty}>У господарстві поки немає записаних людей.</p>
      ) : (
        <ul className={styles.list}>
          {members.map((member, index) => (
            <li key={member._id ?? index} className={styles.card}>
              <div className={styles.name}>
                {member.surname} {member.name} {member.fatherName}
                {member.isOwner && <span className={styles.badge}>Власник</span>}
                {!member.dateOfRegistration && <span className={styles.dischargeBadge}>Не зареєстровано</span>}
                {member.dateOfDischarge && (
                  <span className={styles.dischargeBadge}>
                    {inputDate(member.dateOfDischarge) <= localToday()
                      ? 'Знято з реєстрації'
                      : 'Заплановано зняття'}
                  </span>
                )}
              </div>
              <dl className={styles.dates}>
                <div>
                  <dt>Дата народження</dt>
                  <dd>{formatDate(member.birthday)}</dd>
                </div>
                <div>
                  <dt>Реєстрація</dt>
                  <dd>{formatDate(member.dateOfRegistration)}</dd>
                </div>
                <div>
                  <dt>Зняття з реєстрації</dt>
                  <dd>{formatDate(member.dateOfDischarge)}</dd>
                </div>
              </dl>
              <div className={styles.actions}>
                <button
                  type="button"
                  disabled={isSubmitting || !member._id}
                  onClick={() => {
                    setEditingMember(member);
                    setError('');
                    setIsFormOpen(true);
                  }}
                >
                  Редагувати
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || !member._id}
                  onClick={() => handleDelete(member)}
                >
                  Видалити
                </button>
              </div>
            </li>
          ))}
        </ul>
      ))}

      {error && <p className={styles.error} role="alert">{error}</p>}

      {isFormOpen && (
        <form ref={formRef} key={editingMember?._id ?? 'new'} className={styles.form} onSubmit={handleSubmit}>
          <h4 className={styles.formTitle}>{editingMember ? 'Редагувати людину' : 'Додати людину'}</h4>
          <label>
            Прізвище
            <input name="surname" type="text" defaultValue={editingMember?.surname} required />
          </label>
          <label>
            Ім&apos;я
            <input name="name" type="text" defaultValue={editingMember?.name} required />
          </label>
          <label>
            По батькові
            <input name="fatherName" type="text" defaultValue={editingMember?.fatherName} required />
          </label>
          <label>
            Дата народження
            <input name="birthday" type="date" defaultValue={inputDate(editingMember?.birthday)} required />
          </label>
          <label>
            Дата реєстрації
            <input name="dateOfRegistration" type="date" defaultValue={inputDate(editingMember?.dateOfRegistration)} />
          </label>
          <p>Якщо людина ніколи тут не була зареєстрована, залиште дату реєстрації порожньою.</p>
          <label>
            Дата зняття з реєстрації
            <input name="dateOfDischarge" type="date" defaultValue={inputDate(editingMember?.dateOfDischarge)} />
          </label>
          <label className={styles.check}>
            <input name="isOwner" type="checkbox" defaultChecked={editingMember?.isOwner} />
            Власник домогосподарства
          </label>
          <button type="submit" className={styles.submit} disabled={isSubmitting}>
            {isSubmitting ? 'Зберігаємо...' : 'Зберегти'}
          </button>
          <button type="button" className={styles.toggle} onClick={closeForm} disabled={isSubmitting}>
            Повернутися до списку
          </button>
        </form>
      )}
    </div>
  );
};

export default MembersPanel;
