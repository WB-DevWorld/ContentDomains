export type Visibility = "public" | "private" | "person" | "link";
export const VISIBILITY_LABEL: Record<Exclude<Visibility, "public">, string> = { private: "Only you can see this", person: "Shared with chosen people", link: "Shared by link" };
/** True when a library photo can be opened by everyone once it is a profile picture. One that follows its post can (media.ts). */
export function openToEveryone(privacy?: { visibility: Visibility; follows?: string }) { return !privacy || privacy.visibility === "public" || privacy.follows === "post"; }
