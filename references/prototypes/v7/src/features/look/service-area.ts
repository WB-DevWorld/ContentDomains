import { fineAreas, listFineAreas, resolvePlace } from "../studio/places.ts";

export type DesiredArea = { id: string; label: string; country: string };
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function serviceCountryCode(country: string) {
  if (/^[A-Z]{2}$/.test(country)) return country;
  return (
    Object.keys(fineAreas).find((code) => regionNames.of(code) === country) ??
    ""
  );
}

export function approvedServiceAreas(
  countries: string[],
  reviewed: boolean,
): DesiredArea[] {
  const codes = new Set([
    ...Object.keys(fineAreas),
    ...countries.map(serviceCountryCode).filter(Boolean),
  ]);
  return [...codes]
    .flatMap((country) => {
      const names = reviewed
        ? listFineAreas(country)
        : (fineAreas[country] ?? []);
      return names.flatMap((name) => {
        const place = resolvePlace(country, name);
        return place?.status === "catalogue"
          ? [
              {
                id: place.id,
                label: place.name + ", " + regionNames.of(country),
                country,
              },
            ]
          : [];
      });
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function coversDesiredArea(
  country: string,
  areas: readonly string[],
  desired: DesiredArea | undefined,
) {
  if (!desired) return true;
  const code = serviceCountryCode(country);
  return (
    code === desired.country &&
    areas.some((area) => {
      const place = resolvePlace(code, area);
      return place?.status === "catalogue" && place.id === desired.id;
    })
  );
}
