import type { Metadata, Viewport } from "next";
import Shell from "@/components/Shell";
import EnrichmentRunner from "@/features/enrichment/EnrichmentRunner";
import PwaState from "@/components/PwaState";
import ConnectedShell from "@/features/connected/Shell";
import { SessionProvider } from "@/features/connected/session";
import { isPreview } from "@/features/connected/mode";
import "./globals.css";
export const metadata: Metadata = {
  title: { default: "Feed | Matlao", template: "%s | Matlao" },
  description:
    isPreview ? "A private Matlao prototype with sample posts and activity stored on your device." : "Discover hair inspiration, share your ideas and tell the story behind the look.",
  manifest: "/manifest.webmanifest",
  robots: { index: !isPreview && process.env.MATLAO_INDEXING_ENABLED === "true", follow: !isPreview && process.env.MATLAO_INDEXING_ENABLED === "true" },
  icons: { apple: "/icons/apple-touch-icon.png", icon: "/icons/icon-192.png" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: isPreview ? "#271824" : "#ffffff",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-GH">
      <body className={isPreview ? undefined : "ct-app"}>
        {isPreview ? <><Shell>{children}</Shell><PwaState /><EnrichmentRunner /></> : <SessionProvider><ConnectedShell>{children}</ConnectedShell></SessionProvider>}
      </body>
    </html>
  );
}
