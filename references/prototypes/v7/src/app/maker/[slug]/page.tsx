import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { looks } from "@/data/catalog";
import { MakerProfile } from "@/features/look/Detail";

type RouteProps = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return Array.from(new Set(looks.map((look) => look.makerSlug)), (slug) => ({
    slug,
  }));
}

export async function generateMetadata({
  params,
}: RouteProps): Promise<Metadata> {
  const { slug } = await params;
  const look = looks.find((item) => item.makerSlug === slug);
  if (!look) return { title: "Maker unavailable" };
  return {
    title: `${look.maker}’s collections`,
    description: `Explore hair collections by ${look.maker} in ${look.area}, ${look.country}.`,
  };
}

export default async function MakerPage({ params }: RouteProps) {
  const { slug } = await params;
  const portfolio = looks.filter((look) => look.makerSlug === slug);
  if (!portfolio.length) notFound();
  return <MakerProfile portfolio={portfolio} />;
}
