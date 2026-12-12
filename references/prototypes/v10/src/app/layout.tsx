import type { Metadata, Viewport } from "next";
import Shell from "@/components/Shell";
import EnrichmentRunner from "@/features/enrichment/EnrichmentRunner";
import PwaState from "@/components/PwaState";
import "./globals.css";
export const metadata: Metadata = {
  title: { default: "Feed | Matlao", template: "%s | Matlao" },
  description:
    "Share a photo or video, talk about it and join the conversation. A private prototype with sample posts and activity stored on your device.",
  manifest: "/manifest.webmanifest",
  robots: { index: false, follow: false },
  icons: { apple: "/icons/apple-touch-icon.png", icon: "/icons/icon-192.png" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#fbfaf7",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-GH">
      <body>
        <Shell>{children}</Shell>
        <PwaState />
        <EnrichmentRunner />
      </body>
    </html>
  );
}
