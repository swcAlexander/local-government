import styles from './page.module.scss';

export default function DocumentsPage() {
  return <main className={styles.page}>
    <h1>Документи</h1>
    <p>Формування документів на основі даних вашого профілю.</p>
    <a className={styles.tile} href="/pages/writeoff"><span>Акт списання</span><small>Заповнити позицію майна, підставу та сформувати макет для друку</small></a>
  </main>;
}
