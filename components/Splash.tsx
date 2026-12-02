"use client";

import Script from "next/script";
import { useEffect, useRef } from "react";

/**
 * Opening splash (minimal): the logo and name fade in at the centre, then each glides to its
 * own place in the header while the background fades and the page appears underneath.
 *
 * The splash is in the first paint (server-rendered). The early script decides, before
 * anything shows, whether to play it: once per browser tab, never on reloads.
 * <html data-splash="play">  playing (header logo hidden so it isn't shown twice)
 * <html data-splash="skip">  done or skipped
 */
const EARLY_SCRIPT = `(function(){try{
var d=document.documentElement;
if(sessionStorage.getItem("ns-splash")){d.setAttribute("data-splash","skip");return;}
sessionStorage.setItem("ns-splash","1");
d.setAttribute("data-splash","play");
setTimeout(function(){d.setAttribute("data-splash","skip");},5000);
}catch(e){document.documentElement.setAttribute("data-splash","skip");}})();`;

const HOLD_MS = 1100; // fade in, then a short pause before moving
const MOVE_MS = 850;
const MIN_VISIBLE_MS = 800; // at least this long after the logo has loaded
const EASE = "cubic-bezier(0.65, 0, 0.35, 1)";

export default function Splash() {
  const rootRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLImageElement>(null);
  const wordRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const html = document.documentElement;
    const root = rootRef.current;
    if (!root || html.getAttribute("data-splash") !== "play") return;
    const finish = () => html.setAttribute("data-splash", "skip");
    let done = false;
    const end = () => {
      if (!done) {
        done = true;
        finish();
      }
    };

    // A tap or key press skips straight to the page.
    root.addEventListener("click", end);
    window.addEventListener("keydown", end, { once: true });

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let timer = 0;
    let cancelled = false;

    const glide = () => {
      if (done) return;
      const bg = root.querySelector<HTMLElement>(".splash-bg");
      const fade = bg?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduce ? 300 : MOVE_MS, easing: EASE, fill: "forwards" });

      if (!reduce) {
        // Glide each piece onto its twin in the header (same image, so the hand-over is seamless).
        const pairs: [HTMLElement | null, HTMLElement | null][] = [
          [markRef.current, document.querySelector<HTMLElement>(".site-header .brand-logo")],
          [wordRef.current, document.querySelector<HTMLElement>(".site-header .brand-wordmark")],
        ];
        for (const [from, to] of pairs) {
          if (!from || !to) continue;
          const a = from.getBoundingClientRect();
          const b = to.getBoundingClientRect();
          if (!a.width || !b.width) continue;
          const dx = b.left + b.width / 2 - (a.left + a.width / 2);
          const dy = b.top + b.height / 2 - (a.top + a.height / 2);
          const s = b.width / a.width;
          // Move the wrapper, not the image: the image has its own fade-in animation on transform.
          const mover = from.parentElement ?? from;
          mover.animate([{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px) scale(${s})` }], {
            duration: MOVE_MS,
            easing: EASE,
            fill: "forwards",
          });
        }
      } else {
        root.querySelector<HTMLElement>(".splash-stage")?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" });
      }

      if (fade) fade.onfinish = end;
      else end();
    };

    // Start the glide once the logo is actually on screen (slow phones may load it late), and
    // keep it visible long enough to read.
    Promise.all([markRef.current, wordRef.current].map((img) => img?.decode?.().catch(() => undefined))).then(() => {
      if (cancelled) return;
      timer = window.setTimeout(glide, Math.max(MIN_VISIBLE_MS, HOLD_MS - performance.now()));
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      root.removeEventListener("click", end);
      window.removeEventListener("keydown", end);
    };
  }, []);

  return (
    <>
      <div ref={rootRef} id="splash" className="splash" aria-hidden="true">
        <div className="splash-bg" />
        <div className="splash-stage">
          <picture>
            <source srcSet="/logo-mark-dark.png" media="(prefers-color-scheme: dark)" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img ref={markRef} className="splash-mark" src="/logo-mark.png" alt="" width={228} height={162} fetchPriority="high" />
          </picture>
          <picture>
            <source srcSet="/logo-wordmark-dark.png" media="(prefers-color-scheme: dark)" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img ref={wordRef} className="splash-word" src="/logo-wordmark.png" alt="" width={473} height={87} fetchPriority="high" />
          </picture>
        </div>
      </div>
      <Script id="splash-early" strategy="beforeInteractive">
        {EARLY_SCRIPT}
      </Script>
    </>
  );
}
