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
        Styling credit <small>Optional · public</small>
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
          <option value="">Leave unspecified</option>
          <option value="self">Styled by {publisher}</option>
          <option value="other">Credit another person or salon</option>
        </select>
      </label>
      {value?.kind === "other" && (
        <label className="st-field">
          Stylist or salon name
          <input
            value={value.name}
            maxLength={100}
            required
            autoComplete="off"
            onChange={(e) => onChange({ kind: "other", name: e.target.value })}
          />
          <small>
            Use the name they want shown. You’ll still be listed as the
            publisher.
          </small>
        </label>
      )}
    </div>
  );
}
