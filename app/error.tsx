"use client";

import { useEffect } from "react";

/**
 * Safety net: if anything on the page crashes, show a friendly message with a way back
 * instead of a blank or broken page. (Outside the app's language system, so it is bilingual.)
 */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Page error:", error);
  }, [error]);

  return (
    <main className="wrap main" style={{ paddingTop: 48 }}>
      <section className="card" role="alert" style={{ maxWidth: 560, margin: "0 auto", textAlign: "center" }}>
        <h2>Something went wrong</h2>
        <p lang="hi">कुछ गड़बड़ हो गई। कृपया फिर से कोशिश करें।</p>
        <p className="muted">Please try again. Your papers were not saved, so you may need to add them again.</p>
        <div className="row" style={{ justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary" onClick={() => reset()}>
            Try again · फिर कोशिश करें
          </button>
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            Reload page
          </button>
        </div>
      </section>
    </main>
  );
}
