"use client";
import { useState } from "react";
import {
  countryNames,
  marketAudit,
  marketConfig,
  saveMarketRules,
  type MarketRules,
} from "../shop/catalog";
import "../shop/shop.css";
import { getAccount } from "../account/actor";
type Field =
  | "officialCountries"
  | "deliveryCountries"
  | "externalCountries"
  | "officialCategories"
  | "externalCategories"
  | "domains";
export function ShopMarketSettings() {
  const [rules, setRules] = useState<MarketRules>(marketConfig),
    [reason, setReason] = useState(""),
    [notice, setNotice] = useState("");
  function options(
    field: Field,
    caption: string,
    choices: Record<string, string>,
  ) {
    return (
      <fieldset>
        <legend>{caption}</legend>
        {Object.entries(choices).map(([id, label]) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={rules[field].includes(id)}
              onChange={(e) =>
                setRules({
                  ...rules,
                  [field]: e.target.checked
                    ? [...rules[field], id]
                    : rules[field].filter((v) => v !== id),
                })
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
    );
  }
  return (
    <section className="mb-card ms-settings">
      <h2>Shop markets</h2>
      <p>
        Changes apply across the sample shop, feed and search on this device.
        Existing customers keep their order and refund history.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            saveMarketRules(rules, reason);
            setReason("");
            setNotice("Market settings saved.");
          } catch (e) {
            setNotice(
              e instanceof Error
                ? e.message
                : "Could not save market settings.",
            );
          }
        }}
      >
        <label>
          <input
            type="checkbox"
            checked={rules.officialEnabled}
            onChange={(e) =>
              setRules({ ...rules, officialEnabled: e.target.checked })
            }
          />
          Enable official shop
        </label>
        {options(
          "officialCountries",
          "Official shop available in",
          countryNames,
        )}
        {options("officialCategories", "Official Hair categories", {
          "Styling tools": "Styling tools",
          Accessories: "Accessories",
        })}
        {options(
          "deliveryCountries",
          "Eligible delivery countries",
          countryNames,
        )}
        <label>
          <input
            type="checkbox"
            checked={rules.externalEnabled}
            onChange={(e) =>
              setRules({ ...rules, externalEnabled: e.target.checked })
            }
          />
          Enable FLAIROC
        </label>
        {options("externalCountries", "FLAIROC visible in", countryNames)}
        {options("externalCategories", "FLAIROC Hair categories", {
          Wigs: "Wigs",
        })}
        {options("domains", "Eligible content domains", { Hair: "Hair" })}
        <label>
          Reason for change
          <input
            value={reason}
            required
            maxLength={250}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <button type="submit">Save market settings</button>
      </form>
      <p role="status">{notice}</p>
      <details>
        <summary>Market change history</summary>
        {marketAudit()
          .slice()
          .reverse()
          .map((r, i) => (
            <div key={r.at + "-" + i}>
              <p>
                {getAccount(r.by).name} · {new Date(r.at).toLocaleString()} ·{" "}
                {r.reason}
              </p>
              <ul>
                {(Object.keys(r.after) as (keyof MarketRules)[])
                  .filter(
                    (key) =>
                      JSON.stringify(r.before[key]) !==
                      JSON.stringify(r.after[key]),
                  )
                  .map((key) => (
                    <li key={key}>
                      {key}: {String(r.before[key]) || "—"} →{" "}
                      {String(r.after[key]) || "—"}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
      </details>
    </section>
  );
}
