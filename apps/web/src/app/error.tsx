"use client";
// A calm recovery screen for any page that fails while rendering (EA-050). The shell, sign-in
// and navigation stay in place; only the page area is replaced. The error is reported through
// the browser error reporter (M-126): type, message, stack and page path only.
import Link from "next/link";
import { useEffect, useRef } from "react";
import { reportCaughtError } from "@/features/analytics/error-reports";

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { reportCaughtError(error); }, [error]);
  // Screen readers and keyboards land on the message, not on whatever was focused before.
  useEffect(() => { heading.current?.focus(); }, []);
  return (
    <div className="ct-empty" role="alert">
      <h1 ref={heading} tabIndex={-1}>Something went wrong on this page.</h1>
      <p>Anything already saved on Matlao is safe. Try again, or go back to the feed. If it keeps happening, let us know through Help.</p>
      <div className="ct-actions">
        <button className="ct-button" type="button" onClick={() => reset()}>Try again</button>
        <Link className="ct-button ct-button-soft" href="/">Open the feed</Link>
      </div>
    </div>
  );
}
