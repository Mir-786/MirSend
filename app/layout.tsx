import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MirSend — Send files directly",
  description: "MirSend: private peer-to-peer file and text transfer. No cloud file storage.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
