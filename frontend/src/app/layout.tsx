import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { UnderwriterBadge } from "@/components/UnderwriterBadge";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Underwriter review queue",
  description: "Review UK startup cyber insurance applications with an explainable risk score.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col text-[13px] leading-5">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
          <div className="mx-auto flex h-12 max-w-[1400px] items-center gap-6 px-6">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span aria-hidden className="grid size-6 place-items-center rounded-md bg-ink text-[11px] text-white">
                UW
              </span>
              Review queue
            </Link>
            <span className="text-ink-3">Cyber · UK startups</span>
            <div className="ml-auto">
              <UnderwriterBadge />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-6 py-6">{children}</main>
        <footer className="border-t border-line py-3 text-center text-[11px] text-ink-3">
          Practice project. Invented data, factors and prices; not real insurance rates.
        </footer>
      </body>
    </html>
  );
}
