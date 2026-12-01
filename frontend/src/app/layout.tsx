import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TAKT — Universal Media Extraction Workbench",
  description:
    "Precision universal video and audio downloader powered by yt-dlp and FFmpeg.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#09090B] text-[#F4F4F5] selection:bg-[#FF4D00] selection:text-[#09090B]">
        {children}
      </body>
    </html>
  );
}
