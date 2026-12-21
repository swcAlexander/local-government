import Link from 'next/link';
import styles from './backLink.module.scss';

export default function BackLink() {
  return (
    <Link href="/pages/household" className={styles.back} aria-label="До погосподарської книги" title="До погосподарської книги">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 12H5M12 5l-7 7 7 7" />
      </svg>
    </Link>
  );
}
