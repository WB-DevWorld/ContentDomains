import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { looks } from "@/data/catalog";
import { getAttachedServices } from "@/data/services";
import { LookDetail } from "@/features/look/Detail";

type RouteProps = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return looks.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({
  params,
}: RouteProps): Promise<Metadata> {
  const { slug } = await params;
  const look = looks.find((item) => item.slug === slug);
  if (!look) return { title: "Look unavailable" };
  const publicOrigin = process.env.NEXT_PUBLIC_SITE_URL;
  const canonical = publicOrigin
    ? new URL(`/look/${look.slug}/`, publicOrigin).href
    : undefined;
  const images = publicOrigin
    ? [{ url: new URL(look.image, publicOrigin).href, alt: look.alt }]
    : undefined;
  return {
    title: `${look.title} by ${look.maker}`,
    description: look.description,
    alternates: canonical ? { canonical } : undefined,
    openGraph: {
      title: `${look.title} by ${look.maker}`,
      description: look.description,
      url: canonical,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: `${look.title} by ${look.maker}`,
      description: look.description,
      images,
    },
  };
}

export default async function LookPage({ params }: RouteProps) {
  const { slug } = await params;
  const look = looks.find((item) => item.slug === slug);
  if (!look) notFound();
  return <LookDetail look={look} services={getAttachedServices(look.slug)} />;
}
