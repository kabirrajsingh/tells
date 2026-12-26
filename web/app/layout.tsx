import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#0b0f14",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  title: "TELLS · visual VALORANT scouting",
  description:
    "Where opponents put their placeable utility, how their Operator sets up, and which early cues give their round away. Every number shows its sample size.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
