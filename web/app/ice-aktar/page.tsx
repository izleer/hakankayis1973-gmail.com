import Link from 'next/link';
import type { Metadata } from 'next';
import { ArchiveImporter } from '@/components/ArchiveImporter';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Yedeği görüntüle',
  description:
    'izleer .izleer yedeğinizi hesap açmadan, dosyayı sunucuya yüklemeden tarayıcınızda görüntüleyin.',
};

export default function ImportPage() {
  return (
    <main>
      <header className={styles.topBar}>
        <Link href="/" className={styles.brand}>
          izleer
        </Link>
        <nav className={styles.nav} aria-label="Sayfa bağlantıları">
          <Link href="/giris" className={styles.navLink}>
            Giriş
          </Link>
          <Link href="/kayit" className={styles.navLink}>
            Kayıt
          </Link>
        </nav>
      </header>
      <ArchiveImporter />
    </main>
  );
}
