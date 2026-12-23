'use client';

import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import HouseholdForm from '../HouseholdForm';
import styles from './styles.module.scss';

const AddHouseBlock = () => {
  const router = useRouter();
  const { status: sessionStatus, data: session } = useSession();
  const status = sessionStatus === 'authenticated' && !session?.user?.id ? 'unauthenticated' : sessionStatus;

  if (status === 'loading') return <main className={styles.addForm}>Завантаження...</main>;
  if (status === 'unauthenticated') {
    return <main className={styles.addForm}>Увійдіть або зареєструйтесь для додавання господарства.</main>;
  }

  return (
    <main>
      <HouseholdForm onSaved={() => {
        router.push('/pages/household');
        router.refresh();
      }} />
    </main>
  );
};

export default AddHouseBlock;
