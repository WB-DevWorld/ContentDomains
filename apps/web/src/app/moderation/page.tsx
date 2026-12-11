import ModerationQueue from "@/features/connected/ModerationQueue";
export const metadata = { title: "Moderation", robots: { index: false, follow: false } };
export default function ModerationPage() {
  return <ModerationQueue />;
}
