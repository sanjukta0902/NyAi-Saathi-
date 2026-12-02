"use client";

import { useEffect, useRef } from "react";

/**
 * Animated page background (styles: "Animated background with cursor light" in globals.css):
 * - a fine navy diamond lattice drifting slowly,
 * - a soft gold light that follows the cursor (trailing it smoothly), lighting the lattice
 *   lines gold around it,
 * - on phones, or when the mouse is still, the light drifts slowly on its own.
 *
 * Position is written as CSS variables on this element only (not the whole page), so moving
 * the light doesn't make the browser restyle everything.
 */
const FOLLOW = 0.09; // how quickly the light catches up with the cursor (0-1 per frame)
const IDLE_MS = 3500; // still this long -> start drifting on its own

export default function BackgroundFx() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = window.matchMedia("(hover: none)").matches;

    let x = window.innerWidth * 0.3;
    let y = window.innerHeight * 0.25;
    let tx = x;
    let ty = y;
    let lastMove = coarse ? -Infinity : performance.now();
    let raf = 0;
    const t0 = performance.now();

    const set = () => {
      el.style.setProperty("--mx", `${x.toFixed(1)}px`);
      el.style.setProperty("--my", `${y.toFixed(1)}px`);
    };
    set();
    if (reduce) {
      el.dataset.ready = "1";
      return;
    }

    const tick = (now: number) => {
      raf = 0;
      if (document.hidden) return;
      const idle = now - lastMove > IDLE_MS;
      if (idle) {
        // Slow, looping wander across the screen.
        const t = (now - t0) / 1000;
        const w = window.innerWidth;
        const h = window.innerHeight;
        tx = w * (0.5 + 0.36 * Math.sin(t * 0.21));
        ty = h * (0.45 + 0.3 * Math.sin(t * 0.17 + 1.3));
      }
      const k = idle ? 0.02 : FOLLOW;
      x += (tx - x) * k;
      y += (ty - y) * k;
      set();
      // Keep animating while drifting or still catching up; otherwise rest until the next move.
      if (idle || Math.abs(tx - x) > 0.5 || Math.abs(ty - y) > 0.5) raf = requestAnimationFrame(tick);
      else idleTimer = window.setTimeout(wake, IDLE_MS);
    };
    let idleTimer = 0;
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      tx = e.clientX;
      ty = e.clientY;
      lastMove = performance.now();
      window.clearTimeout(idleTimer);
      wake();
    };
    const onVisible = () => {
      if (!document.hidden) wake();
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onVisible);
    el.dataset.ready = "1";
    wake();
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(idleTimer);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return (
    <div ref={ref} className="bg-fx" aria-hidden="true">
      <div className="bg-lattice" />
      <div className="bg-glow" />
      <div className="bg-lattice bg-lattice-lit" />
    </div>
  );
}
