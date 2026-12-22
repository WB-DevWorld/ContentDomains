import { ConnectedSaved } from "@/features/connected/Saved";
export const metadata = { title: "Saved", robots: { index: false, follow: false } };
export default function SavedPage() {
  return <ConnectedSaved />;
}
