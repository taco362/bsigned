import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { AccountMenu } from "@/components/account/AccountMenu";
import { RoleNav } from "@/components/account/RoleNav";
import { MARKET_URL } from "@/lib/config";
import "./globals.css";

// 글꼴·색은 B6에서 A의 디자인 시스템으로 바꾼다
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "b-signed",
  description: "LP 공동 감정 플랫폼",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="border-b-2">
          <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3">
            <div className="flex items-center gap-4">
              <Link href="/" className="text-2xl font-bold leading-none">
                b-signed
              </Link>
              <Suspense fallback={null}>
                <RoleNav />
              </Suspense>
              <a href={MARKET_URL} className="text-sm underline">
                B-SIDE 마켓으로
              </a>
            </div>
            {/* 세션 쿠키를 읽으므로 Suspense 안에서 따로 그린다 (cacheComponents) */}
            <Suspense fallback={null}>
              <AccountMenu />
            </Suspense>
          </div>
        </header>
        <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</div>
      </body>
    </html>
  );
}
