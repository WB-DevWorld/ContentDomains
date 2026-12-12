import { Avatar } from "@/features/feed/PostMedia";
import type { Account } from "./actor";

export default function AccountPortrait({
  account,
  size = 48,
}: {
  account: Account;
  size?: number;
}) {
  if (account.kind === "Personal")
    return <Avatar makerSlug={account.id} size={size} />;
  return (
    <span
      aria-hidden="true"
      className="ac-monogram"
      style={{ width: size, height: size }}
    >
      {account.name
        .split(" ")
        .map((word) => word[0])
        .slice(0, 2)
        .join("")}
    </span>
  );
}
