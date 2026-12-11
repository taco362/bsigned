import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Black_Han_Sans, IBM_Plex_Mono, IBM_Plex_Sans_KR } from "next/font/google";
import { AccountMenu } from "@/components/account/AccountMenu";
import { RoleNav } from "@/components/account/RoleNav";
import { MARKET_URL } from "@/lib/config";
import "./globals.css";

// 글꼴은 사이트 A(B-SIDE)와 같다. 한글 글리프는 Google이 나눈 구간별로 필요한 부분만 내려받는다
const plexSans = IBM_Plex_Sans_KR({
  variable: "--font-plex-sans",
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
});

const blackHan = Black_Han_Sans({
  variable: "--font-black-han",
  weight: "400",
  subsets: ["latin"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  weight: ["400", "500"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "b-signed",
  description: "LP 공동 감정 플랫폼 — 감정사 3명의 BLS 집계 서명 인증서",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${plexSans.variable} ${blackHan.variable} ${plexMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="border-b-2 border-ink">
          <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              {/* 로고: B-SIDE와 같은 계열의 다른 서비스로 보이게 핑크 면 스티커를 붙인다 */}
              <Link href="/" className="flex items-center gap-2 text-ink">
                <span className="font-display text-2xl leading-none">b-signed</span>
                <span className="-rotate-6 rounded-full bg-pink px-2 py-0.5 text-xs font-bold text-[#10142f]">공동 감정</span>
              </Link>
              <Suspense fallback={null}>
                <RoleNav />
              </Suspense>
              <a href={MARKET_URL} className="text-sm text-ink-soft hover:text-ink hover:underline">
                B-SIDE 마켓으로 →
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
