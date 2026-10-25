import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import { SCRIPT_TEMA } from "@/lib/tema";
import { SincronizarTema } from "./sincronizar-tema";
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
    // suppressHydrationWarning: o script do tema muda data-tema antes do React.
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      {/* suppressHydrationWarning: extensões do navegador (ex.: ColorZilla) põem
          atributos no <body> antes do React carregar. */}
      <body className="flex min-h-full flex-col font-sans" suppressHydrationWarning>
        {/* Aplica o tema escolhido antes da página aparecer (sem piscar o claro). */}
        <Script id="tema" strategy="beforeInteractive">
          {SCRIPT_TEMA}
        </Script>
        {children}
        <SincronizarTema />
      </body>
    </html>
  );
}
