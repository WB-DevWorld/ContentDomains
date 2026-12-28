/**
 * What happened after a save on a long settings page (M-196). It stays in view under the
 * header while the page scrolls, because the button pressed can be thousands of pixels below.
 */
export function SavedNote({ issue, receipt }: { issue: string; receipt: string }) {
  return <>
    {issue && <p className="ct-error-text ap-said" role="alert">{issue}</p>}
    {receipt && <p className="mb-notice ap-said" role="status">{receipt}</p>}
  </>;
}
