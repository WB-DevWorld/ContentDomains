/**
 * A page drawn on the server (M-175) shows its buttons before its scripts have arrived, and a press in that
 * time did nothing. This small script stands in the page itself and notes the last press; when the page
 * runs and knows who is there, that one press is done.
 */
export type EarlyPress = { button: HTMLButtonElement | null; name: string; nth: number; at: number; /** The address it was pressed on: a press never follows somebody to another page. */ page: string };
type Watch = { press: EarlyPress | null; stop: () => void };
declare global { interface Window { matlaoEarly?: Watch } }

/** Later than this the person has gone on to something else, and a page that acts by itself would only surprise. */
export const EARLY_PRESS_MS = 20_000;

/**
 * Runs before anything else, so it is written for the page as it comes: no imports, nothing newer than the
 * browsers Matlao supports. Only plain buttons: a form's own button has already sent its form.
 */
export const EARLY_PRESS_SCRIPT = `(function(){
  var name=function(b){return (b.getAttribute("aria-label")||b.textContent||"").replace(/\\s+/g," ").trim()};
  var watch={press:null,stop:function(){document.removeEventListener("click",note,true)}};
  function note(e){
    watch.press=null;
    var b=e.target&&e.target.closest?e.target.closest("button"):null;
    if(!b||b.type!=="button"||b.disabled)return;
    var called=name(b);
    var same=[].slice.call(document.querySelectorAll("button")).filter(function(x){return name(x)===called});
    watch.press={button:b,name:called,nth:same.indexOf(b),at:Date.now(),page:location.href};
  }
  document.addEventListener("click",note,true);
  window.matlaoEarly=watch;
})()`;

const nameOf = (button: HTMLButtonElement) => (button.getAttribute("aria-label") || button.textContent || "").replace(/\s+/g, " ").trim();

/**
 * The button that was pressed, or the one that took its place: once a member is known the page is drawn afresh.
 * Null when it is gone, switched off, says something else now, or the press is too long ago.
 */
export function pressedButton(press: EarlyPress, buttons: readonly HTMLButtonElement[], now: number, page: string): HTMLButtonElement | null {
  if (now - press.at > EARLY_PRESS_MS || press.page !== page || !press.name) return null;
  const same = buttons.filter(button => nameOf(button) === press.name);
  const found = press.button && same.includes(press.button) ? press.button : same[press.nth];
  return found && !found.disabled ? found : null;
}
