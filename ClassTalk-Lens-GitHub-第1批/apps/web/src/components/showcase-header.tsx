import Link from "next/link";
import styles from "../app/showcase.module.css";

export function ShowcaseHeader({ demo = false }: { demo?: boolean }) {
  return (
    <header className={styles.topbar}>
      <div className={styles.headerInner}>
        <Link className={styles.brand} href="/">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
          ClassTalk Lens
        </Link>
        <nav aria-label="作品导航" className={styles.nav}>
          <Link href="/" aria-current={demo ? undefined : "page"}>项目案例</Link>
          <Link href="/demo" aria-current={demo ? "page" : undefined}>虚拟互动演示</Link>
          <Link href="/projects" prefetch={false}>研究工作台 <span aria-hidden="true">↗</span></Link>
        </nav>
      </div>
    </header>
  );
}
