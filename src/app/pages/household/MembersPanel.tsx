'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import RelationshipsBoard from './RelationshipsBoard';
import type { Household } from './household';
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
  households: Household[];
  onChange: (members: Member[]) => void;
  onBusyChange?: (busy: boolean) => void;
};

const inputDate = (value?: string | null) => value?.slice(0, 10) ?? '';

const MembersPanel = ({ householdId, members, households, onChange, onBusyChange }: Props) => {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLinkSaving, setIsLinkSaving] = useState(false);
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
          disabled={isSubmitting || isLinkSaving}
          onClick={() => {
            setEditingMember(null);
            setError('');
            setIsFormOpen(true);
          }}
        >
          + Додати людину
        </button>
      </div>}

      {!isFormOpen && (
        <RelationshipsBoard householdId={householdId} members={members} households={households}
          disabled={isSubmitting} onBusyChange={(busy) => { setIsLinkSaving(busy); onBusyChange?.(busy); }}
          onEdit={(member) => { setEditingMember(member); setError(''); setIsFormOpen(true); }}
          onDelete={handleDelete} />
      )}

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
