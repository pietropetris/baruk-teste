"use client";

import { useEffect, useState } from "react";
import { CircleAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

/**
 * Links enviados pelo próprio Supabase (e-mail padrão, ou "Send password recovery"
 * no painel) voltam para o app com a sessão no fragmento da URL (#access_token=…),
 * que o servidor não enxerga: o proxy manda para o login. Aqui, no navegador, o
 * fragmento vira sessão e a pessoa segue para definir a senha. Link vencido
 * (#error_code=otp_expired) mostra o aviso.
 */
export function LinkSupabase() {
  const [vencido, setVencido] = useState(false);

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    const p = new URLSearchParams(hash);

    if (p.get("error") || p.get("error_code")) {
      queueMicrotask(() => setVencido(true));
      history.replaceState(null, "", window.location.pathname + window.location.search);
      return;
    }

    const tipo = p.get("type");
    const acesso = p.get("access_token");
    const renovacao = p.get("refresh_token");
    if (!acesso || !renovacao || (tipo !== "recovery" && tipo !== "invite")) return;

    history.replaceState(null, "", window.location.pathname + window.location.search);
    createClient()
      .auth.setSession({ access_token: acesso, refresh_token: renovacao })
      .then(({ error }) => {
        if (error) setVencido(true);
        else window.location.replace("/definir-senha");
      });
  }, []);

  if (!vencido) return null;
  return (
    <p
      role="alert"
      className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      Este link expirou ou já foi usado. Use &ldquo;Esqueci minha senha&rdquo; para receber outro.
    </p>
  );
}
