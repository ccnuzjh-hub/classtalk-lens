import Link from "next/link";

export function AppHeader() {
  return (
    <header className="topbar">
      <Link className="brand" href="/">
        <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
        <span>ClassTalk Lens</span>
      </Link>
      <nav className="topnav" aria-label="研究工作台导航">
        <Link href="/">作品案例</Link>
        <Link href="/projects">课堂项目</Link>
        <Link href="/frameworks">编码框架</Link>
        <Link href="/calibration">校准工作台</Link>
        <Link href="/evaluation">金标准课堂集</Link>
        <Link href="/settings/models">模型设置</Link>
        <Link className="button-link button-link-small" href="/projects/new">新建项目</Link>
      </nav>
    </header>
  );
}
