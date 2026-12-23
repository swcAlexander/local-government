'use client';

import { useEffect, useState } from 'react';
import { signOut, useSession } from 'next-auth/react';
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
  actDate: string;
  actCommunity: string;
  actCommissionChair: string;
  actCommissionChairPosition: string;
  actApproverName: string;
  actApproverPosition: string;
  actCommissionMembers: string[];
  hasPassword: boolean;
  hasGoogle: boolean;
  twoFactorEnabled: boolean;
}

type Notice = { type: 'error' | 'success'; text: string } | null;
type ProfileForm = Pick<Profile, 'actDate' | 'actCommunity' | 'actCommissionChair' | 'actCommissionChairPosition' | 'actApproverName' | 'actApproverPosition' | 'actCommissionMembers'> & {
  fullName: string; position: string; settlement: string; organization: string;
  katottg: string; phone: string; edrpou: string; shortName: string;
};

const NoticeText = ({ notice }: { notice: Notice }) =>
  notice ? (
    <p role="status" className={notice.type === 'error' ? styles.error : styles.success}>
      {notice.text}
    </p>
  ) : null;

const ProfilePage = () => {
  const { data: session, status } = useSession();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [form, setForm] = useState<ProfileForm>({
    fullName: '', position: '', settlement: '', organization: '',
    katottg: '', phone: '', edrpou: '', shortName: '', actDate: '', actCommunity: '',
    actCommissionChair: '', actCommissionChairPosition: '', actApproverName: '', actApproverPosition: '', actCommissionMembers: [],
  });
  const [loadError, setLoadError] = useState('');
  const [profileNotice, setProfileNotice] = useState<Notice>(null);
  const [passwordNotice, setPasswordNotice] = useState<Notice>(null);
  const [passwords, setPasswords] = useState({ current: '', next: '', repeat: '' });
  const [busy, setBusy] = useState(false);
  const [factorSetup, setFactorSetup] = useState<{ setup: string; secret: string; qrCode: string } | null>(null);
  const [factorCode, setFactorCode] = useState('');
  const [factorNotice, setFactorNotice] = useState<Notice>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  useEffect(() => {
    if (status !== 'authenticated' || !session?.user?.id) return;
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
          actDate: body.data.actDate || '',
          actCommunity: body.data.actCommunity || '',
          actCommissionChair: body.data.actCommissionChair || '',
          actCommissionChairPosition: body.data.actCommissionChairPosition || '',
          actApproverName: body.data.actApproverName || '',
          actApproverPosition: body.data.actApproverPosition || '',
          actCommissionMembers: body.data.actCommissionMembers || [],
        });
      })
      .catch(() => active && setLoadError('Не вдалося завантажити профіль.'));
    return () => {
      active = false;
    };
  }, [status, session?.user?.id]);

  const factorAction = async (action: 'setup' | 'enable' | 'disable') => {
    setBusy(true);
    setFactorNotice(null);
    try {
      const response = await fetch('/api/profile/two-factor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, setup: factorSetup?.setup, code: factorCode }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Не вдалося змінити налаштування.');
      if (action === 'setup') {
        setFactorSetup(body);
      } else if (action === 'enable') {
        setRecoveryCodes(body.codes);
        setFactorSetup(null);
        setFactorCode('');
      } else {
        await signOut({ callbackUrl: '/' });
      }
    } catch (error) {
      setFactorNotice({ type: 'error', text: error instanceof Error ? error.message : 'Не вдалося змінити налаштування.' });
    } finally {
      setBusy(false);
    }
  };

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

  if (recoveryCodes) return (
    <main className={styles.page}>
      <h1>Збережіть резервні коди</h1>
      <p>Кожен код можна використати лише один раз. Вони показуються тільки зараз: збережіть їх у безпечному місці до виходу зі сторінки.</p>
      <ul className={styles.recoveryCodes}>{recoveryCodes.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
      <p>Усі сесії завершено. Без програми автентифікації та резервного коду автоматичне відновлення доступу неможливе.</p>
      <button className={styles.submit} type="button" onClick={() => signOut({ callbackUrl: '/' })}>
        Я зберіг коди — увійти знову
      </button>
    </main>
  );
  if (status === 'loading') return <main className={styles.page}><p>Завантаження...</p></main>;
  if (status !== 'authenticated' || !session?.user?.id) {
    return (
      <main className={styles.page}>
        <h1>Профіль</h1>
        <p>Увійдіть, щоб переглянути й змінити свої дані.</p>
      </main>
    );
  }

  const setField = (name: Exclude<keyof typeof form, 'actCommissionMembers'>) => (event: React.ChangeEvent<HTMLInputElement>) =>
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
            <h2>Дані для акта списання</h2>
            <label className={styles.field}>Назва громади в акті<input value={form.actCommunity} onChange={setField('actCommunity')} maxLength={150} /></label>
            <label className={styles.field}>Дата акта<input type="date" value={form.actDate} onChange={setField('actDate')} /></label>
            <label className={styles.field}>Голова комісії (ПІБ)<input value={form.actCommissionChair} onChange={setField('actCommissionChair')} maxLength={150} /></label>
            <label className={styles.field}>Посада голови комісії<input value={form.actCommissionChairPosition} onChange={setField('actCommissionChairPosition')} maxLength={150} /></label>
            <label className={styles.field}>Керівник, який затверджує акт (ПІБ)<input value={form.actApproverName} onChange={setField('actApproverName')} maxLength={150} /></label>
            <label className={styles.field}>Посада керівника<input value={form.actApproverPosition} onChange={setField('actApproverPosition')} maxLength={150} /></label>
            <label className={styles.field}>Члени комісії (по одному на рядок)<textarea rows={4} value={form.actCommissionMembers.join('\n')} onChange={(event) => setForm((current) => ({ ...current, actCommissionMembers: event.target.value.split('\n').slice(0, 20) }))} /></label>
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
          <section className={`${styles.card} ${styles.passwordCard}`}>
            <h2>Двофакторна автентифікація</h2>
            <p className={styles.hint}>
              {profile.twoFactorEnabled
                ? 'Увімкнено для входу з паролем і через Google.'
                : 'Додайте код із застосунку-автентифікатора до входу.'}
            </p>
            {!profile.twoFactorEnabled && !factorSetup && (
              <>
                {!session.twoFactorCanConfigure && <p>Для налаштування вийдіть і знову увійдіть.</p>}
                <button type="button" className={styles.submit} disabled={busy || !session.twoFactorCanConfigure}
                  onClick={() => factorAction('setup')}>Налаштувати</button>
              </>
            )}
            {factorSetup && (
              <>
                <p>Відскануйте QR-код або введіть ключ вручну в застосунку.</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className={styles.qrCode} src={factorSetup.qrCode} alt="QR-код для застосунку автентифікації" />
                <code className={styles.secret}>{factorSetup.secret}</code>
              </>
            )}
            {(factorSetup || profile.twoFactorEnabled) && (
              <form className={styles.factorForm} onSubmit={(event) => { event.preventDefault(); factorAction(profile.twoFactorEnabled ? 'disable' : 'enable'); }}>
                <label className={styles.field}>
                  {profile.twoFactorEnabled ? 'Код із застосунку або резервний код' : 'Код із застосунку'}
                  <input value={factorCode} onChange={(event) => setFactorCode(event.target.value)}
                    autoComplete="one-time-code" maxLength={64} required />
                </label>
                <button type="submit" className={styles.submit} disabled={busy}>
                  {profile.twoFactorEnabled ? 'Вимкнути захист' : 'Увімкнути захист'}
                </button>
              </form>
            )}
            <NoticeText notice={factorNotice} />
          </section>
        </div>
      )}
    </main>
  );
};

export default ProfilePage;
