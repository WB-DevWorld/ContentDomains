import { resolvePlace } from "./places.ts";

// Selected GeoNames populated-place points, CC BY 4.0. Each ID links to the
// individual source at https://www.geonames.org/{id}/. A point is not a boundary.
const centers = [
  {
    id: 2303722,
    country: "GH",
    name: "Adabraka",
    latitude: 5.55985,
    longitude: -0.2127,
  },
  {
    id: 8457021,
    country: "GH",
    name: "Jamestown",
    latitude: 5.53346,
    longitude: -0.21357,
  },
  {
    id: 2306119,
    country: "GH",
    name: "Aburi",
    latitude: 5.84802,
    longitude: -0.17449,
  },
  {
    id: 2318527,
    country: "NG",
    name: "Yaba",
    latitude: 6.51395,
    longitude: 3.37389,
  },
] as const;

export type SuggestedPlace = { country: string; name: string; parent: string };
type Position = Pick<
  GeolocationCoordinates,
  "latitude" | "longitude" | "accuracy"
>;
const radiusMeters = 250;
const radians = (degrees: number) => (degrees * Math.PI) / 180;
function distanceMeters(a: Position, b: (typeof centers)[number]) {
  const haversine =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

export function suggestPlace(coords: Position): SuggestedPlace | undefined {
  const { latitude, longitude, accuracy } = coords;
  if (
    ![latitude, longitude, accuracy].every(Number.isFinite) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180 ||
    accuracy <= 0 ||
    accuracy >= radiusMeters
  )
    return;
  // The entire reported uncertainty circle must fit within our small demo radius.
  const matches = centers.filter(
    (center) => distanceMeters(coords, center) + accuracy <= radiusMeters,
  );
  if (matches.length !== 1) return;
  const center = matches[0];
  const place = resolvePlace(center.country, center.name);
  if (place?.status === "catalogue")
    return { country: center.country, name: place.name, parent: place.parent };
}

export function locationIssue(code: number) {
  if (code === 1)
    return "Location access is off. You can enter this post’s country and neighbourhood below.";
  if (code === 3)
    return "The location check timed out. Try again or enter the location below.";
  return "Your device couldn’t find its location. Enter this post’s country and neighbourhood below.";
}
