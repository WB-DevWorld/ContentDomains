import { notFound } from "next/navigation";
import Link from "next/link";
import { edits, looks, type Look } from "@/data/catalog";
import { LookGrid } from "@/features/discovery/Gallery";
import { isPreview } from "@/features/connected/mode";
export const dynamicParams = false;
export function generateStaticParams() {
  return edits.map(({ slug }) => ({ slug }));
}
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  return { title: edits.find((e) => e.slug === slug)?.title ?? "Collection" };
}
export default async function Collection({ params }: Props) {
  if (!isPreview) notFound();
  const { slug } = await params;
  const edit = edits.find((e) => e.slug === slug);
  if (!edit) notFound();
  return (
    <div className="page-wrap interior">
      <Link className="back-text" href="/collections/">
        ‹ All collections
      </Link>
      <p className="eyebrow">Editorial collection</p>
      <h1>{edit.title}</h1>
      <p className="lede">{edit.description}</p>
      <LookGrid
        items={edit.items
          .map((id) => looks.find((l) => l.slug === id))
          .filter((l): l is Look => Boolean(l))}
      />
    </div>
  );
}
