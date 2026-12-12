import type { Metadata, Viewport } from "next";
import ConnectedShell from "@/features/connected/Shell";
import { SessionProvider } from "@/features/connected/session";
import "./globals.css";
import "./tokens.css";
const indexing = process.env.MATLAO_INDEXING_ENABLED === "true";
export const metadata: Metadata = {
  title: { default: "Feed | Matlao", template: "%s | Matlao" },
  description: "Discover hair inspiration, share your ideas and tell the story behind the look.",
  manifest: "/manifest.webmanifest",
  robots: { index: indexing, follow: indexing },
  icons: { apple: "/icons/apple-touch-icon.png", icon: "/icons/icon-192.png" },
  // Home Screen web app on iPhone and iPad (M-053).
  appleWebApp: { capable: true, title: "Matlao", statusBarStyle: "default" },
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
      <body className="ct-app">
        <SessionProvider><ConnectedShell>{children}</ConnectedShell></SessionProvider>
      </body>
    </html>
  );
}
