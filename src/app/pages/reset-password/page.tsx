'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import styles from '../profile/page.module.scss';

const ResetPasswordPage = () => {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get('token') || '');
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (password !== repeatPassword) {
      setError('Паролі не збігаються.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error || 'Не вдалося змінити пароль.');
        return;
      }
      setSuccess(true);
    } catch {
      setError('Не вдалося змінити пароль. Спробуйте пізніше.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className={styles.page}>
      <h1>Відновлення пароля</h1>
      {success ? (
        <section className={styles.card}>
          <p>Пароль змінено. Поверніться на головну сторінку, щоб увійти з новим паролем.</p>
          <Link href="/">Повернутися до входу</Link>
        </section>
      ) : (
        <form className={styles.card} onSubmit={submit}>
          {!token && <p className={styles.error}>У посиланні відсутній токен відновлення.</p>}
          <label className={styles.field}>
            Новий пароль
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={6}
              maxLength={72}
              required
            />
          </label>
          <label className={styles.field}>
            Повторіть новий пароль
            <input
              type="password"
              value={repeatPassword}
              onChange={(event) => setRepeatPassword(event.target.value)}
              autoComplete="new-password"
              minLength={6}
              maxLength={72}
              required
            />
          </label>
          {error && <p className={styles.error} role="alert">{error}</p>}
          <button type="submit" className={styles.submit} disabled={loading || !token}>
            {loading ? 'Зачекайте...' : 'Зберегти новий пароль'}
          </button>
        </form>
      )}
    </main>
  );
};

export default ResetPasswordPage;
