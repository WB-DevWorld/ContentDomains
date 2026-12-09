import AccountChooser from "@/features/account/AccountChooser";
import ConnectedAccount from "@/features/connected/Account";
import { isPreview } from "@/features/connected/mode";
export const metadata = { title: "Your account", robots: { index: false, follow: false } };
export default function Page() {
  return isPreview ? <AccountChooser /> : <ConnectedAccount />;
}
