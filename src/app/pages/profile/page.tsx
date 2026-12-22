'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import styles from './page.module.scss';

interface Profile {
  email: string;
  fullName: string;
  position: string;
  settlement: string;
  organization: string;
  katottg: string;
  phone: string;
  edrpou: string;
  shortName: string;
  hasPassword: boolean;
  hasGoogle: boolean;
}

type Notice = { type: 'error' | 'success'; text: string } | null;

const NoticeText = ({ notice }: { notice: Notice }) =>
  notice ? (
    <p role="status" className={notice.type === 'error' ? styles.error : styles.success}>
      {notice.text}
    </p>
  ) : null;

const ProfilePage = () => {
  const { status } = useSession();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [form, setForm] = useState({
    fullName: '', position: '', settlement: '', organization: '',
    katottg: '', phone: '', edrpou: '', shortName: '',
  });
  const [loadError, setLoadError] = useState('');
  const [profileNotice, setProfileNotice] = useState<Notice>(null);
  const [passwordNotice, setPasswordNotice] = useState<Notice>(null);
  const [passwords, setPasswords] = useState({ current: '', next: '', repeat: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status !== 'authenticated') return;
    let active = true;
    fetch('/api/profile', { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        if (!active) return;
        setProfile(body.data);
        setForm({
          fullName: body.data.fullName,
          position: body.data.position,
          settlement: body.data.settlement,
          organization: body.data.organization,
          katottg: body.data.katottg,
          phone: body.data.phone,
          edrpou: body.data.edrpou,
          shortName: body.data.shortName,
        });
      })
      .catch(() => active && setLoadError('Не вдалося завантажити профіль.'));
    return () => {
      active = false;
    };
  }, [status]);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileNotice(null);
    setBusy(true);
    try {
      const response = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const body = await response.json();
      if (!response.ok) {
        setProfileNotice({ type: 'error', text: body.error || 'Не вдалося зберегти дані.' });
        return;
      }
      setProfile(body.data);
      setProfileNotice({ type: 'success', text: 'Дані збережено.' });
    } catch {
      setProfileNotice({ type: 'error', text: 'Не вдалося зберегти дані.' });
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordNotice(null);
    if (passwords.next !== passwords.repeat) {
      setPasswordNotice({ type: 'error', text: 'Паролі не збігаються.' });
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/profile/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: passwords.current, newPassword: passwords.next }),
      });
      const body = await response.json();
      if (!response.ok) {
        setPasswordNotice({ type: 'error', text: body.error || 'Не вдалося зберегти пароль.' });
        return;
      }
      setProfile((current) => (current ? { ...current, hasPassword: true } : current));
      setPasswords({ current: '', next: '', repeat: '' });
      setPasswordNotice({ type: 'success', text: 'Пароль збережено.' });
    } catch {
      setPasswordNotice({ type: 'error', text: 'Не вдалося зберегти пароль.' });
    } finally {
      setBusy(false);
    }
  };

  if (status === 'loading') return <main className={styles.page}><p>Завантаження...</p></main>;
  if (status !== 'authenticated') {
    return (
      <main className={styles.page}>
        <h1>Профіль</h1>
        <p>Увійдіть, щоб переглянути й змінити свої дані.</p>
      </main>
    );
  }

  const setField = (name: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [name]: event.target.value }));

  return (
    <main className={`${styles.page} ${styles.profilePage}`}>
      <h1>Профіль</h1>
      {loadError && <p className={styles.error}>{loadError}</p>}
      {profile && (
        <div className={styles.cards}>
          <form className={styles.card} onSubmit={saveProfile}>
            <h2>Особисті дані</h2>
            <label className={styles.field}>
              Email
              <input type="email" value={profile.email} disabled readOnly />
            </label>
            <label className={styles.field}>
              ПІБ
              <input
                value={form.fullName}
                onChange={setField('fullName')}
                maxLength={150}
                autoComplete="name"
                placeholder="Прізвище Ім’я По батькові"
              />
              <span className={styles.hint}>Використовуватиметься в документах.</span>
            </label>
            <label className={styles.field}>
              Скорочений підпис (ПІБ)
              <input
                value={form.shortName}
                onChange={setField('shortName')}
                maxLength={150}
                placeholder="Наприклад, І. Іваненко"
              />
              <span className={styles.hint}>Текстове ім’я для майбутніх документів, не електронний підпис.</span>
            </label>
            <label className={styles.field}>
              Посада
              <input
                value={form.position}
                onChange={setField('position')}
                maxLength={150}
                autoComplete="organization-title"
                placeholder="Наприклад, староста"
              />
              <span className={styles.hint}>Використовуватиметься в документах.</span>
            </label>
            <label className={styles.field}>
              Організація
              <input
                value={form.organization}
                onChange={setField('organization')}
                maxLength={150}
                autoComplete="organization"
                placeholder="Назва громади або ради"
              />
            </label>
            <label className={styles.field}>
              ЄДРПОУ громади
              <input
                value={form.edrpou}
                onChange={setField('edrpou')}
                maxLength={150}
                inputMode="numeric"
                placeholder="Код ЄДРПОУ"
              />
            </label>
            <label className={styles.field}>
              Населений пункт
              <input
                value={form.settlement}
                onChange={setField('settlement')}
                maxLength={150}
                placeholder="Наприклад, Куликовичі"
              />
              <span className={styles.hint}>Згодом до нього можна буде прив’язати точку на карті.</span>
            </label>
            <label className={styles.field}>
              КАТОТТГ-код населеного пункту
              <input
                value={form.katottg}
                onChange={setField('katottg')}
                maxLength={150}
                placeholder="Код населеного пункту"
              />
            </label>
            <label className={styles.field}>
              Телефон
              <input
                type="tel"
                value={form.phone}
                onChange={setField('phone')}
                maxLength={150}
                autoComplete="tel"
                placeholder="+380 ..."
              />
            </label>
            <NoticeText notice={profileNotice} />
            <button type="submit" className={styles.submit} disabled={busy}>
              Зберегти
            </button>
          </form>

          <form className={`${styles.card} ${styles.passwordCard}`} onSubmit={savePassword}>
            <h2>{profile.hasPassword ? 'Змінити пароль' : 'Встановити пароль'}</h2>
            {!profile.hasPassword && (
              <p className={styles.hint}>
                Ви входили через Google. Встановіть пароль, щоб також входити за email.
              </p>
            )}
            {profile.hasPassword && (
              <label className={styles.field}>
                Поточний пароль
                <input
                  type="password"
                  value={passwords.current}
                  onChange={(event) => setPasswords((p) => ({ ...p, current: event.target.value }))}
                  autoComplete="current-password"
                  required
                />
              </label>
            )}
            <label className={styles.field}>
              Новий пароль
              <input
                type="password"
                value={passwords.next}
                onChange={(event) => setPasswords((p) => ({ ...p, next: event.target.value }))}
                autoComplete="new-password"
                minLength={6}
                required
              />
            </label>
            <label className={styles.field}>
              Повторіть пароль
              <input
                type="password"
                value={passwords.repeat}
                onChange={(event) => setPasswords((p) => ({ ...p, repeat: event.target.value }))}
                autoComplete="new-password"
                minLength={6}
                required
              />
            </label>
            <NoticeText notice={passwordNotice} />
            <button type="submit" className={styles.submit} disabled={busy}>
              Зберегти пароль
            </button>
          </form>
        </div>
      )}
    </main>
  );
};

export default ProfilePage;
