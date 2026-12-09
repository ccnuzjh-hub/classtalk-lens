import type { Metadata } from "next";
import { ShowcaseHeader } from "@/components/showcase-header";
import { ShowcaseDemo } from "@/components/showcase-demo";
import styles from "../showcase.module.css";

export const metadata: Metadata = {
  title: "虚拟互动演示 · ClassTalk Lens",
  description: "用虚构的纸桥实验课堂体验结构审核、编码复核与候选规则评估。",
};

export default function DemoPage() {
  return (
    <main className={styles.showcase}>
      <ShowcaseHeader demo />
      <div className={styles.container}>
        <header className={styles.demoIntro}>
          <p className={styles.kicker}>虚拟互动演示 / 虚构数据</p>
          <h1>从一句课堂对话开始</h1>
          <p className={styles.lede}>确认一句话的切分，复核一个 SOLO 标签，再试着评估、发布和回滚候选规则。操作和结果都在本页模拟。</p>
        </header>
        <ShowcaseDemo />
      </div>
    </main>
  );
}
