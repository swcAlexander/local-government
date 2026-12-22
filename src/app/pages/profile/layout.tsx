import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Профіль користувача',
  description: 'Дані користувача та пароль',
};

export default function ProfileLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <>{children}</>;
}
