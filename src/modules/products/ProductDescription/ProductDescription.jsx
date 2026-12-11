import styles from './ProductDescription.module.scss';

/**
 * ProductDescription — Server Component
 *
 * Renders parsed rich-text product description without ArticleReader's
 * document-level light/dark theme toggle.
 *
 * @param {{ html: string }} props
 */
export default function ProductDescription({ html }) {
  if (!html || typeof html !== 'string' || !html.trim()) {
    return null;
  }

  return (
    <section
      id="product-description"
      className={styles.descriptionSection}
      aria-label="توضیحات محصول"
    >
      <header className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>توضیحات و معرفی محصول</h2>
      </header>

      <div
        className={styles.proseCard}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </section>
  );
}
