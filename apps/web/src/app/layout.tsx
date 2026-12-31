import type { Metadata, Viewport } from "next";
import { preload } from "react-dom";
import ConnectedShell from "@/features/connected/Shell";
import { SessionProvider } from "@/features/connected/session";
import { EARLY_PRESS_SCRIPT } from "@/features/connected/early-press";
import { SHOP_SHOWN_SCRIPT } from "@/features/connected/shop-shown";
import "./globals.css";
import "./tokens.css";
const indexing = process.env.MATLAO_INDEXING_ENABLED === "true";
export const metadata: Metadata = {
  title: { default: "Feed | Matlao", template: "%s | Matlao" },
  description: "Discover hair inspiration, share your ideas and tell the story behind the look.",
  manifest: "/manifest.webmanifest",
  robots: { index: indexing, follow: indexing },
  icons: { apple: "/icons/apple-touch-icon.png?v=2", icon: "/icons/icon-192.png?v=2" },
  // Home Screen web app on iPhone and iPad (M-053).
  appleWebApp: { capable: true, title: "Matlao", statusBarStyle: "default" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#fbfaf7",
  // Lets the bottom navigation and install bar clear the iPhone home indicator through
  // env(safe-area-inset-*); the body pads the sides for the landscape notch.
  viewportFit: "cover",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // The body face renders nearly every word: fetch it with the HTML, not after the CSS.
  preload("/fonts/dm-sans-latin-wght-normal.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <html lang="en-GH" suppressHydrationWarning>
      <body className="ct-app">
        {/* M-218: whether this visitor has a Shop, before the menu is drawn. */}
        <script dangerouslySetInnerHTML={{ __html: SHOP_SHOWN_SCRIPT }} />
        {/* Before the content, so that a press on it is noted from the first moment it can be seen. */}
        <script dangerouslySetInnerHTML={{ __html: EARLY_PRESS_SCRIPT }} />
        <SessionProvider><ConnectedShell>{children}</ConnectedShell></SessionProvider>
        {/* Site analytics (M-125): an empty script unless Umami is set up on this server. */}
        <script src="/stats-loader/" defer />
      </body>
    </html>
  );
}
