import Link from 'next/link';
import type { Metadata } from 'next';
import { ArchiveImporter } from '@/components/ArchiveImporter';
import { getT } from '@/lib/i18n/server';
import styles from './page.module.css';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t('Yedeği görüntüle'),
    description: t(
      'izleer .izleer yedeğinizi hesap açmadan, dosyayı sunucuya yüklemeden tarayıcınızda görüntüleyin.',
    ),
  };
}

export default async function ImportPage() {
  const t = await getT();
  return (
    <main>
      <header className={`${styles.topBar} no-print`}>
        <Link href="/" className={styles.brand}>
          izleer
        </Link>
        <nav className={styles.nav} aria-label={t('Sayfa bağlantıları')}>
          <Link href="/giris" className={styles.navLink}>
            {t('Giriş yap')}
          </Link>
          <Link href="/kayit" className={styles.navLink}>
            {t('Hesap oluştur')}
          </Link>
        </nav>
      </header>
      <ArchiveImporter />
    </main>
  );
}
