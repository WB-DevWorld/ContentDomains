"use client";
// Shown only when the app's outer layout itself fails (EA-050). It replaces the whole document,
// so it brings its own <html>, <body> and styles. The error is reported through the browser
// error reporter (M-126): type, message, stack and page path only.
import { useEffect } from "react";
import { reportCaughtError } from "@/features/analytics/error-reports";
import "./globals.css";
import "./tokens.css";
import "@/features/connected/connected.css";

export default function GlobalError({ error, reset, retry }: { error: unknown; reset: () => void; retry?: () => void }) {
  useEffect(() => { reportCaughtError(error); }, [error]);
  // Next 16.3+: retry() refetches the page and then clears the boundary; reset() only clears it.
  return (
    <html lang="en-GH">
      <head><title>Something went wrong | Matlao</title></head>
      <body className="ct-app">
        <main className="ct-empty" role="alert">
          <h1>Something went wrong on this page.</h1>
          <p>Anything already saved on Matlao is safe. Try again, or go back to the feed. If it keeps happening, let us know through Help.</p>
          <div className="ct-actions">
            <button className="ct-button" type="button" onClick={() => (retry ?? reset)()}>Try again</button>
            {/* A full page load, since the app's own navigation failed with the layout. */}
            <a className="ct-button ct-button-soft" href="/">Open the feed</a>
          </div>
        </main>
      </body>
    </html>
  );
}
