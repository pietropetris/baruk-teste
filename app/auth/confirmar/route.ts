import type { EmailOtpType } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Destino dos links enviados por e-mail (convite, redefinição de senha).
// O modelo de e-mail do Supabase precisa apontar para cá com token_hash e type:
//   {{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=invite
const TIPOS: EmailOtpType[] = ["invite", "recovery", "email", "magiclink", "email_change"];

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const tipo = searchParams.get("type") as EmailOtpType | null;

  if (tokenHash && tipo && TIPOS.includes(tipo)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: tipo });

    // Convite e redefinição: a pessoa define a senha antes de entrar no app.
    if (!error) redirect(tipo === "invite" || tipo === "recovery" ? "/definir-senha" : "/");
    console.error("Link de e-mail inválido:", error.status, error.code, error.message);
  }

  redirect("/login?erro=link");
}
