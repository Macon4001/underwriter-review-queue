import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Geist_Mono, Mulish } from "next/font/google";
import { ResetDemoButton } from "@/components/ResetDemoButton";
import { UnderwriterBadge } from "@/components/UnderwriterBadge";
import "./globals.css";

// Mulish (formerly Muli) is the brand typeface; it is a variable font, so Regular, Bold and Black all load.
const mulish = Mulish({ variable: "--font-mulish", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Underwriting review queue · Doberman Insurance",
  description: "Review UK startup cyber insurance applications with an explainable risk score.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={`${mulish.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col text-[13px]">
        {/* The logo sits on white, with clear space around it, at its 120px minimum width or more. */}
        <header className="sticky top-0 z-30 border-b border-line bg-surface">
          <div className="mx-auto flex h-[92px] max-w-[1400px] items-center gap-8 px-6">
            <Link href="/" aria-label="Doberman Insurance: review queue home" className="shrink-0">
              <Image
                src="/brand/doberman-lockup.png"
                alt="Doberman Insurance"
                width={140}
                height={63}
                preload
                unoptimized
                className="h-[63px] w-[140px]"
              />
            </Link>
            <nav aria-label="Main" className="flex h-full items-stretch">
              <Link
                href="/"
                aria-current="page"
                className="relative flex items-center font-bold text-ink after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-accent"
              >
                Review queue
              </Link>
            </nav>
            <span className="hidden text-ink-3 md:inline">Underwriting · Cyber, UK startups</span>
            <div className="ml-auto flex items-center gap-3">
              <ResetDemoButton />
              <UnderwriterBadge />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-6 py-7">{children}</main>
        <footer className="border-t border-line bg-surface py-3 text-center text-[11px] text-ink-3">
          Practice project. Invented data, factors and prices; not real insurance rates.
        </footer>
      </body>
    </html>
  );
}
