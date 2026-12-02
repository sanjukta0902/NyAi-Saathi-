import Script from "next/script";

/**
 * Opening splash: the logo appears, the name wipes in, then everything spins down and the
 * screen drains away to reveal the site. Pure CSS (see "Opening splash" in globals.css), so
 * it is already on screen in the first paint, before any JavaScript loads.
 *
 * The small script runs before the page becomes interactive:
 * - shows the splash only once per browser tab (not on every reload), and
 * - lets a tap or key press skip it.
 */
const SKIP_SCRIPT = `(function(){try{
var d=document.documentElement;
var skip=function(){d.setAttribute("data-splash","skip");};
if(sessionStorage.getItem("ns-splash")){skip();return;}
sessionStorage.setItem("ns-splash","1");
document.addEventListener("click",function(e){if(e.target&&e.target.closest&&e.target.closest("#splash"))skip();});
document.addEventListener("animationend",function(e){if(e.target&&e.target.id==="splash")skip();});
window.addEventListener("keydown",skip,{once:true});
setTimeout(skip,4000);
}catch(e){}})();`;

export default function Splash() {
  return (
    <>
      <div id="splash" className="splash" aria-hidden="true">
        <div className="splash-stage">
          <div className="splash-ripple" />
          <div className="splash-ripple splash-ripple-2" />
          <picture className="splash-mark">
            <source srcSet="/logo-mark-dark.png" media="(prefers-color-scheme: dark)" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.png" alt="" width={228} height={162} fetchPriority="high" />
          </picture>
          <div className="splash-word">
            <picture>
              <source srcSet="/logo-wordmark-dark.png" media="(prefers-color-scheme: dark)" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-wordmark.png" alt="" width={473} height={87} fetchPriority="high" />
            </picture>
            <span className="splash-shine" />
          </div>
          <div className="splash-line" />
        </div>
      </div>
      <Script id="splash-skip" strategy="beforeInteractive">
        {SKIP_SCRIPT}
      </Script>
    </>
  );
}
