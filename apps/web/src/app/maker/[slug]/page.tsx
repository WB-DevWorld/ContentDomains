import { redirect } from "next/navigation";
import { profilePath } from "@/features/connected/mode";
// v10 opened a person at /maker/<slug>/. Connected profiles live at /profile/?id=<id>; keep the v10 address working.
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  redirect(profilePath((await params).slug));
}
