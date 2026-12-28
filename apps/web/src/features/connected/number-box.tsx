"use client";
import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from "react";
import { readNumber, type NumberRules } from "./number-box-rules";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "min" | "max" | "step"> & Omit<NumberRules, "optional"> & {
  value: number | string | null | undefined;
  /** The number, or NaN while what is typed can't be read. */
  onNumber?: (value: number) => void;
  /** For boxes that may be left empty: the same, and null when empty. */
  onLimit?: (value: number | null) => void;
  /** With `onText`: the box may be left empty. */
  optional?: boolean;
  /** For pages that keep drafts as text: plain digits once readable, otherwise exactly what was typed. */
  onText?: (value: string) => void;
};
const keyOf = (value: Props["value"]) => value == null ? "" : String(value);
const shown = (key: string) => key === "NaN" ? "" : key;

/**
 * A box for one number (M-196). It keeps what the person typed, says beside it what is wrong,
 * and stops its form from being sent until it is right. A page that saves without a form asks
 * `numbersReady()` first.
 */
export function NumberBox({ value, onNumber, onLimit, onText, min, max, decimals, optional = Boolean(onLimit), ...input }: Props) {
  const rules = { min, max, decimals, optional };
  const key = keyOf(value);
  const [text, setText] = useState(shown(key));
  const [sent, setSent] = useState(key);
  // A new value from outside (loaded, saved or undone) replaces the text; our own echo does not.
  if (key !== sent) { setSent(key); setText(shown(key)); }
  const [touched, setTouched] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const issueId = useId();
  const issue = input.disabled ? "" : readNumber(text, rules).issue;
  // An empty box is not wrong until the person has been in it.
  const said = text.trim() || touched ? issue : "";
  useEffect(() => { box.current?.setCustomValidity(issue); }, [issue]);
  return <>
    <input {...input} ref={box} type="text" autoComplete="off" inputMode={decimals ? "decimal" : "numeric"} value={text} data-number-box=""
      aria-invalid={said ? true : input["aria-invalid"]} aria-describedby={[input["aria-describedby"], said && issueId].filter(Boolean).join(" ") || undefined}
      onChange={event => {
        const typed = event.target.value;
        const read = readNumber(typed, rules);
        const plain = read.issue ? typed : keyOf(read.value);
        setTouched(true); setText(typed); setSent(onText ? plain : keyOf(read.value));
        onText?.(plain); onLimit?.(read.value); onNumber?.(read.value ?? NaN);
      }} />
    {said && <small className="ct-box-issue" id={issueId}>{said}</small>}
  </>;
}

/** False when a number box on the page can't be read; it moves there and the browser says why. */
export function numbersReady(within: ParentNode = document): boolean {
  const wrong = [...within.querySelectorAll<HTMLInputElement>("input[data-number-box]")].find(box => !box.validity.valid);
  // To the middle first: the browser would leave it under the page's fixed header.
  wrong?.scrollIntoView({ block: "center" });
  wrong?.reportValidity();
  return !wrong;
}
