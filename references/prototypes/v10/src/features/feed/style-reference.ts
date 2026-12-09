import type { Look } from "@/data/catalog";

export function referenceAngle(look: Look, index: number, total: number) {
  if (look.slug === "contour-cornrows" && total === 1) return "Video";
  return total > 1 ? `Photo ${index + 1} of ${total}` : "Photo";
}

export function photoShare(
  look: Look,
  index: number,
  total: number,
  note: string,
  origin: string,
) {
  const selected =
    Number.isInteger(index) && index >= 0 && index < total ? index : 0;
  const link = new URL(`/look/${encodeURIComponent(look.slug)}/`, origin);
  if (selected > 0) link.searchParams.set("photo", String(selected + 1));
  const text = [
    `${look.title} · ${referenceAngle(look, selected, total)}`,
    `Posted by ${look.maker} · ${look.area}, ${look.country}`,
    "AI-generated concept on Matlao",
    note.trim(),
  ]
    .filter(Boolean)
    .join("\n");
  return { title: look.title, text, url: link.href };
}
