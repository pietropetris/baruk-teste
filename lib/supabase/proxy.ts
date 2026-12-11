import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// /api/notificacoes: chamada pelo pg_cron, protegida pelo próprio segredo
// (e /api/notificacoes/responder, pela chave assinada de cada notificação).
// /privacidade e /termos: qualquer pessoa pode ler antes de entrar.
const ROTAS_PUBLICAS = ["/login", "/auth/confirmar", "/esqueci-senha", "/api/notificacoes", "/privacidade", "/termos", "/instalar"];

// Renova o token de sessão a cada requisição e redireciona quem não está logado.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers).forEach(([key, value]) =>
            response.headers.set(key, value),
          );
        },
      },
    },
  );

  // Não coloque código entre createServerClient e getClaims():
  // isso pode causar logouts aleatórios difíceis de depurar.
  const { data } = await supabase.auth.getClaims();
  const logado = Boolean(data?.claims);

  const { pathname } = request.nextUrl;
  const publica = ROTAS_PUBLICAS.some((r) => pathname.startsWith(r));

  if (!logado && !publica) {
    return redirecionar(request, "/login", response);
  }
  // Só a tela de login manda quem já está logado para o início. O link de
  // convite (/auth/confirmar) precisa funcionar mesmo com outra sessão aberta.
  if (logado && pathname.startsWith("/login")) {
    return redirecionar(request, "/", response);
  }

  return response;
}

// Redireciona preservando os cookies de sessão que possam ter sido renovados.
function redirecionar(request: NextRequest, path: string, from: NextResponse) {
  const url = request.nextUrl.clone();
  url.pathname = path;
  url.search = "";
  const redirect = NextResponse.redirect(url);
  from.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  return redirect;
}
