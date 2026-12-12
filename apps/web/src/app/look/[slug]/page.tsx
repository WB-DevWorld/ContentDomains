import { redirect } from "next/navigation";
import { postPath } from "@/features/connected/mode";
// v10 opened a look at /look/<slug>/. Connected posts live at /post/?id=<id>; keep the v10 address working.
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  redirect(postPath((await params).slug));
}
