"use client";

import { useEffect, useState } from "react";

const SHOW_AFTER_PX = 480;

export function BackToTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const updateVisibility = () => setVisible(window.scrollY >= SHOW_AFTER_PX);
    updateVisibility();
    window.addEventListener("scroll", updateVisibility, { passive: true });
    return () => window.removeEventListener("scroll", updateVisibility);
  }, []);

  function backToTop() {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  }

  return (
    <button
      aria-hidden={!visible}
      aria-label="回到页面顶部"
      className={`back-to-top${visible ? " back-to-top-visible" : ""}`}
      onClick={backToTop}
      tabIndex={visible ? 0 : -1}
      title="回到顶部"
      type="button"
    >
      <span aria-hidden="true">↑</span>
      <span>顶部</span>
    </button>
  );
}
