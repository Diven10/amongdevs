import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AMONG DEVS // Incident Response Terminal",
  description:
    "Real-time multiplayer technical social-deduction terminal for engineering teams.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] antialiased selection:bg-[#1D1D1F] selection:text-white">
        {children}
      </body>
    </html>
  );
}
