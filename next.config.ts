import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // A integração Vercel + Supabase cria NEXT_PUBLIC_SUPABASE_ANON_KEY (nome
  // antigo da chave pública); aceita os dois nomes.
  env: {
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  },
  // Permite abrir o servidor de desenvolvimento pelo IP da rede local
  // (ex.: testar no celular em http://192.168.1.6:3000). Só vale no `next dev`.
  allowedDevOrigins: ["192.168.*.*"],
  // O modelo do S-21 é lido do disco pela rota de exportação; garante que ele
  // vá junto na publicação.
  outputFileTracingIncludes: {
    "/secretario/registros/exportar": ["./lib/s21/S-21_T.pdf"],
  },
  partialPrefetching: true,
  // Service worker das notificações: sempre a versão mais nova. O CSP vale
  // para os fetch() do próprio worker: o mapa (estilo, tiles, satélite) é de
  // outros domínios e passa por ele, então connect-src precisa liberar https.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'; connect-src 'self' https:" },
        ],
      },
    ];
  },
  // Lembretes dos servos: antes tinham área própria (Contas, Publicações);
  // agora ficam na aba Funções da área Lembretes. Mantém links e notificações antigos.
  async redirects() {
    return [
      { source: "/contas", destination: "/lembretes/funcoes", permanent: true },
      { source: "/publicacoes", destination: "/lembretes/funcoes", permanent: true },
      { source: "/secretario/contas", destination: "/lembretes/funcoes", permanent: true },
      { source: "/secretario/publicacoes", destination: "/lembretes/funcoes", permanent: true },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
