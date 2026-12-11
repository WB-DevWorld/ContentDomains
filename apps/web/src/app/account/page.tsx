import ConnectedAccount from "@/features/connected/Account";
export const metadata = { title: "Your account", robots: { index: false, follow: false } };
export default function Page() {
  return <ConnectedAccount />;
}
