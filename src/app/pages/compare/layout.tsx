import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Порівняння файлів Excel',
  description: 'Застосунок для порівняння файлів Excel Куликовичі',
};

export default function CompareLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <>{children}</>;
}
