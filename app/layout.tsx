import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Droply — Send files directly",
  description: "Private peer-to-peer file transfer. No cloud file storage.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
