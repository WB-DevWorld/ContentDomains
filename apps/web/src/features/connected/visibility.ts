export type Visibility = "public" | "private" | "person" | "link";
export const VISIBILITY_LABEL: Record<Exclude<Visibility, "public">, string> = { private: "Only you can see this", person: "Shared with chosen people", link: "Shared by link" };
