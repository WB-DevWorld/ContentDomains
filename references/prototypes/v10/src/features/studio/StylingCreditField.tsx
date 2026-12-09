import type { StylingCredit } from "./styling-credit";

export default function StylingCreditField({
  value,
  onChange,
  publisher,
}: {
  value?: StylingCredit;
  publisher: string;
  onChange: (value?: StylingCredit) => void;
}) {
  return (
    <div className="st-credit-fields">
      <label className="st-field">
        Credit <small>Optional · public</small>
        <select
          value={value?.kind ?? ""}
          onChange={(e) => {
            const kind = e.target.value;
            onChange(
              kind === "self"
                ? { kind }
                : kind === "other"
                  ? { kind, name: "" }
                  : undefined,
            );
          }}
        >
          <option value="">No credit</option>
          <option value="self">{publisher} (this account)</option>
          <option value="other">Someone else</option>
        </select>
      </label>
      {value?.kind === "other" && (
        <label className="st-field">
          Name to credit
          <input
            value={value.name}
            maxLength={100}
            required
            autoComplete="off"
            onChange={(e) => onChange({ kind: "other", name: e.target.value })}
          />
          <small>
            Use the name they agree to share. The post will still say “Posted by{" "}
            {publisher}”.
          </small>
        </label>
      )}
    </div>
  );
}
