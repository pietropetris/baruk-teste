import type { MetadataRoute } from "next";

// Manifesto do app (atalho na tela inicial do celular). Os ícones são gerados
// por scripts/icones/gerar.mjs.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Baruk",
    short_name: "Baruk",
    description: "Gestão da congregação: relatórios, reuniões e registros",
    lang: "pt-BR",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#4f46e5",
    icons: [
      { src: "/icones/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icones/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icones/icone-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
