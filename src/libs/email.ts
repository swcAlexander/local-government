import nodemailer from 'nodemailer';

export function getMailConfig() {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  const port = Number(SMTP_PORT);
  const invalid: string[] = [];
  if (!SMTP_HOST?.trim()) invalid.push('SMTP_HOST');
  if (!SMTP_PORT || !Number.isInteger(port) || port < 1 || port > 65535) invalid.push('SMTP_PORT');
  if (!['true', 'false'].includes(SMTP_SECURE || '')) invalid.push('SMTP_SECURE');
  if (!SMTP_USER?.trim()) invalid.push('SMTP_USER');
  if (!SMTP_PASSWORD?.trim()) invalid.push('SMTP_PASSWORD');
  if (!SMTP_FROM?.trim()) invalid.push('SMTP_FROM');
  if (invalid.length) throw new Error(`Invalid SMTP configuration: ${invalid.join(', ')}`);
  return {
    host: SMTP_HOST,
    port,
    secure: SMTP_SECURE === 'true',
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    from: SMTP_FROM,
  };
}

export async function sendPasswordResetEmail(email: string, resetUrl: string) {
  const config = getMailConfig();
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.auth,
  });
  await transporter.sendMail({
    from: config.from,
    to: email,
    subject: 'Відновлення пароля',
    text: `Щоб встановити новий пароль, відкрийте це посилання (діє 1 годину): ${resetUrl}\n\nЯкщо ви не запитували зміну пароля, проігноруйте цей лист.`,
    html: `<p>Щоб встановити новий пароль, перейдіть за посиланням (діє 1 годину):</p><p><a href="${resetUrl}">Встановити новий пароль</a></p><p>Якщо ви не запитували зміну пароля, проігноруйте цей лист.</p>`,
  });
}
