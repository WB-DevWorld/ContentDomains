import type { Offering, Post, PublicProfile } from "./contracts";
import { plainText, truncateText } from "./link-preview.ts";
import { lookAddress, personAddress } from "./readable-path.ts";

/**
 * Facts about a page in the form search engines read (schema.org JSON-LD, M-175). Only what the
 * page itself shows a signed-out visitor: nothing guessed, and nothing said about reviews or
 * where a person lives.
 */
type Facts = Record<string, unknown>;
const CONTEXT = "https://schema.org";
/** Text and numbers only when they are there, so no empty fact is stated. */
const known = (facts: Facts): Facts => Object.fromEntries(Object.entries(facts).filter(([, value]) => value !== undefined && value !== null && value !== "" && !(Array.isArray(value) && !value.length)));
const absolute = (origin: string, url?: string | null) => url ? url.startsWith("/") ? origin + url : url : undefined;
const count = (type: string, total?: number) => typeof total === "number" ? { "@type": "InteractionCounter", interactionType: `${CONTEXT}/${type}`, userInteractionCount: total } : undefined;
const price = (minor: number) => (minor / 100).toFixed(2);

/** An article's bold, italic and list marks are not part of its words. */
const withoutMarks = (text: string) => text.replace(/\*\*([^*\n]+)\*\*/gu, "$1").replace(/(?<![\p{L}\p{N}])_([^_\n]+)_(?![\p{L}\p{N}])/gu, "$1").replace(/^[-*] /gmu, "");
/** 64 seconds is "PT64S": ISO 8601 allows seconds alone. */
const isoDuration = (seconds?: number | null) => typeof seconds === "number" && seconds > 0 ? `PT${Math.round(seconds)}S` : undefined;

export function siteFacts(origin: string): Facts {
  return { "@context": CONTEXT, "@type": "WebSite", name: "Matlao", url: origin + "/" };
}

/** `kind` is the author's account kind; without it the author's type is left out instead of guessed. */
export function postFacts(post: Post, origin: string, kind?: string): Facts {
  const title = plainText(post.title || post.caption.trim().split(/\n/u)[0]);
  const authorPath = personAddress(post.author);
  const path = lookAddress(post);
  return known({
    "@context": CONTEXT, "@type": "SocialMediaPosting",
    headline: title && truncateText(title, 110), text: plainText(post.caption), articleBody: post.article ? plainText(withoutMarks(post.article)) : undefined,
    url: path ? origin + path : undefined, datePublished: post.publishedAt, keywords: post.hashtags,
    author: known({ "@type": authorType(kind), name: plainText(post.author.displayName), url: authorPath ? origin + authorPath : undefined }),
    image: post.media.filter(item => item.kind === "image" && item.status === "ready" && item.url).map(item => known({
      "@type": "ImageObject", url: absolute(origin, item.url), width: item.width, height: item.height, caption: item.description?.trim(),
      digitalSourceType: item.madeWithAi ? `${CONTEXT}/TrainedAlgorithmicMediaDigitalSource` : undefined,
    })),
    audio: post.narrationVisibility === "public" && post.narration?.url ? known({
      "@type": "AudioObject", contentUrl: absolute(origin, post.narration.url), duration: isoDuration(post.narration.durationSeconds), uploadDate: post.publishedAt, transcript: post.narration.transcript?.trim(),
    }) : undefined,
    contentLocation: post.place ? { "@type": "Place", name: post.place.name, address: known({ "@type": "PostalAddress", addressLocality: post.place.parentName ?? undefined, addressRegion: post.place.regionName ?? undefined, addressCountry: post.place.countryCode }) } : undefined,
    interactionStatistic: [count("LikeAction", post.likeCount), count("CommentAction", post.commentCount)].filter(Boolean),
  });
}
function authorType(kind?: string) {
  return kind?.toLowerCase() === "organization" ? "Organization" : kind?.toLowerCase() === "personal" ? "Person" : undefined;
}

export function profileFacts(profile: PublicProfile, offerings: Offering[], origin: string): Facts {
  const { account } = profile;
  const path = personAddress(account);
  return known({
    "@context": CONTEXT, "@type": "ProfilePage", url: path ? origin + path : undefined,
    mainEntity: known({
      "@type": authorType(account.kind), name: plainText(account.displayName), alternateName: account.handle ? "@" + account.handle : undefined,
      description: plainText(profile.bio.map(part => part.text).join("")), image: absolute(origin, account.portraitUrl), url: path ? origin + path : undefined,
      interactionStatistic: count("FollowAction", profile.followerCount),
      makesOffer: offerings.map(offering => known({
        "@type": "Offer",
        ...(offering.price ? { priceSpecification: { "@type": "PriceSpecification", minPrice: price(offering.price.minor), priceCurrency: offering.price.currency } } : {}),
        areaServed: offering.kind === "service" ? [...new Set([offering.place, ...offering.serviceAreas].map(place => place.name))] : undefined,
        itemOffered: known({ "@type": offering.kind === "service" ? "Service" : "Product", name: plainText(offering.name), description: plainText(offering.description) }),
      })),
    }),
  });
}

export type ProductForFacts = { id: string; title: string; description?: string; price: number; currency: string; stock: number; image: string | null; images?: { src: string }[]; sku?: string | null; variable?: boolean; sample?: boolean; canBuy?: false; askFirst?: true };
/** Null for a sample product and for one nobody sells: a price for it would not be true. */
export function productFacts(product: ProductForFacts, origin: string, path: string): Facts | null {
  if (product.sample || product.canBuy === false || product.askFirst) return null;
  const availability = `${CONTEXT}/${product.stock > 0 ? "InStock" : "OutOfStock"}`;
  const images = product.images?.length ? product.images.map(image => image.src) : product.image ? [product.image] : [];
  return known({
    "@context": CONTEXT, "@type": "Product", name: plainText(product.title), description: plainText(product.description ?? ""), sku: product.sku ?? undefined, image: images, url: origin + path,
    offers: product.variable
      ? { "@type": "AggregateOffer", lowPrice: product.price.toFixed(2), priceCurrency: product.currency, availability }
      : { "@type": "Offer", price: product.price.toFixed(2), priceCurrency: product.currency, availability, url: origin + path },
  });
}

/** JSON for a script element: "<" is escaped, so no text a member wrote can close it. */
export function factsJson(facts: Facts): string {
  return JSON.stringify(facts).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
