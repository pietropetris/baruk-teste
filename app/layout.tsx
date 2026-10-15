import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    template: "%s · Baruk",
    default: "Baruk",
  },
  description: "Relatórios mensais de serviço de campo",
};

// viewport-fit=cover: no Android (Chrome de ponta a ponta) e no iPhone, a página
// vai até a borda da tela; sem isso, a barra de abas fixa no rodapé fica acima
// da barra de gestos, com conteúdo aparecendo embaixo. A folga da barra de
// gestos fica com env(safe-area-inset-bottom) (ver secretario/abas.tsx).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
