import type { Post } from "./contracts";

// M-173: "Ask for this look". What the message starts with, where the button leads, and what is
// offered instead when nobody can be asked. Pure functions, so the rules can be tested.

type Author = Post["author"];

/** A look can be asked about when its maker takes messages, or offers a service on it. */
export function canAsk(post: Pick<Post, "author" | "ownOfferingKind" | "visibility">) {
  return post.visibility !== "link" && (post.author.takesAsks === true || post.ownOfferingKind === "service");
}

const firstName = (name: string) => name.trim().split(/\s+/u)[0] || name;

/** A first message people can send as it is, or change. */
export function firstMessage(author: Pick<Author, "displayName">, about: "look" | "person") {
  return about === "look"
    ? `Hi ${firstName(author.displayName)}, I would like this look. How much is it, and when are you free?`
    : `Hi ${firstName(author.displayName)}, I like your work. How much do you charge, and when are you free?`;
}

/** The WhatsApp chat with the message in it, and the look it is about. */
export function whatsappLink(url: string, message: string, about: string) {
  const target = new URL(url);
  if (target.origin !== "https://wa.me") throw new Error("WhatsApp could not be opened.");
  target.searchParams.set("text", message.trim() + "\n" + about);
  return target.href;
}

/** Where to find someone who does a look whose own maker cannot be asked. */
export function findMakerHref(post: Pick<Post, "styleCategory" | "hashtags" | "place">) {
  const look = post.styleCategory || post.hashtags?.[0] || "";
  const q = [look, post.place?.name].filter(Boolean).join(" ");
  return look ? "/explore/?q=" + encodeURIComponent(q) : "/explore/";
}
