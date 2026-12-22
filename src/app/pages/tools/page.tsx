'use client';
import { useEffect, useRef, useState } from 'react';
import styles from './styles.module.scss';
import Form from '@/app/(components)/Forms/Form';
import Modal from '@/app/pages/household/Modal';

const toolList = [
  {
    name: "Об'єднання PDF",
    description: 'Об’єднайте кілька документів в один файл.',
    format: 'PDF',
    icon: 'M12 5v14M5 12h14',
  },
  {
    name: "Роз'єднання PDF",
    description: 'Розділіть PDF-документ на окремі частини.',
    format: 'PDF',
    icon: 'M5 12h14M12 5v4M12 15v4',
  },
  {
    name: 'Зменшення PDF',
    description: 'Зменште розмір PDF-файлу.',
    format: 'PDF',
    icon: 'M4 4l6 6M10 5v5H5M20 20l-6-6M14 19v-5h5',
  },
  {
    name: 'Конвертація PDF в JPEG',
    description: 'Перетворіть сторінки PDF на зображення JPEG.',
    format: 'PDF',
    icon: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  },
  {
    name: 'Конвертація JPEG в PDF',
    description: 'Перетворіть зображення JPEG на PDF-документ.',
    format: 'PDF',
    icon: 'M6 3h8l4 4v14H6zM14 3v5h5M9 13h6M9 17h6',
  },
  {
    name: 'Порівняння Excel',
    description: 'Порівняйте дані з двох таблиць Excel.',
    format: 'Excel',
    icon: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14M15 5v14',
  },
];

const Tools = () => {
  const [selectedTool, setSelectedTool] = useState('');
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!selectedTool) {
      triggerRef.current?.focus({ preventScroll: true });
      triggerRef.current = null;
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [selectedTool]);

  return (
    <main className={styles.container}>
      <header className={styles.header}>
        <h1>Інструменти для роботи з файлами</h1>
        <p>Оберіть потрібний інструмент для роботи з PDF або Excel.</p>
      </header>

      <ul className={styles.toolList} aria-label="Інструменти">
        {toolList.map((tool) => (
          <li key={tool.name}>
            <button
              type="button"
              onClick={(event) => {
                triggerRef.current = event.currentTarget;
                setSelectedTool(tool.name);
              }}
              className={`${styles.card} ${tool.format === 'Excel' ? styles.excel : styles.pdf}`}
              aria-haspopup="dialog">
              <span className={styles.cardTop}>
                <span className={styles.icon} aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d={tool.icon} />
                  </svg>
                </span>
                <span className={styles.format}>{tool.format}</span>
              </span>
              <span className={styles.cardTitle}>{tool.name}</span>
              <span className={styles.description}>{tool.description}</span>
              <span className={styles.cardAction} aria-hidden="true">Обрати інструмент →</span>
            </button>
          </li>
        ))}
      </ul>

      {selectedTool && (
        <Modal title={selectedTool} onClose={() => setSelectedTool('')}>
          <div className={styles.modalContent}>
            <Form tools={selectedTool} />
          </div>
        </Modal>
      )}
    </main>
  );
};
export default Tools;
