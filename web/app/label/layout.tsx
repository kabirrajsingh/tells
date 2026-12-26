import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Callout Labeller · TELLS",
};

export default function LabelLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
