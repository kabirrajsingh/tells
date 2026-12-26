import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "How TELLS works · TELLS",
};

export default function MethodLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
