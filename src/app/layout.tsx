import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "무리 MURI — 역할을 내가 정하는 AI 협업방",
  description:
    "여러 AI를 한 방에 모아 역할을 나눠 일시키고, 사람이 중간에 방향을 잡는 채팅형 오케스트레이션 도구. 무료 모델(Gemini·Groq·OpenRouter·Ollama)과 피클·뮤즈 수동 브릿지를 지원합니다.",
  manifest: "/manifest.json",
  icons: { icon: "/favicon.png", apple: "/apple-touch-icon.png" },
  openGraph: {
    title: "무리 MURI — 역할을 내가 정하는 AI 협업방",
    description: "역할 2~8개 AI 협업방 · 중단하고 바로 말하기",
    images: ["/og.png"],
    type: "website",
  },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "무리" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#E2643F",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
