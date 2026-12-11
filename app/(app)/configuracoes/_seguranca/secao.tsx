import Link from "next/link";
import { CircleCheck, Fingerprint, ShieldCheck, Smartphone } from "lucide-react";
import { codigosRestantes } from "@/lib/doisfatores";
import { getPessoa } from "@/lib/pessoa";
import { Cadastro } from "@/app/2fa/cadastro";
import { TituloCartao } from "../../_administracao/titulo";
import { AdicionarFator } from "./adicionar-fator";
import { GerarCodigos } from "./gerar-codigos";

/** Segundo fator da própria conta (migrações 045 e 046): qualquer pessoa pode ativar; para anciãos e comissão de serviço pode ser exigido. */
export async function SecaoSeguranca() {
  const { supabase, pessoa, userId } = await getPessoa();

  const [{ data: fatores }, { data: claims }, { data: congregacao }] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.auth.getClaims(),
    pessoa
      ? supabase
          .from("congregacoes")
          .select("exigir_2fa")
          .eq("id", pessoa.congregacao_id)
          .maybeSingle<{ exigir_2fa: boolean }>()
      : Promise.resolve({ data: null }),
  ]);
  const temApp = (fatores?.totp ?? []).length > 0;
  const passkeys = (fatores?.webauthn ?? []).length;
  const cadastrado = temApp || passkeys > 0;
  const confirmado = (claims?.claims as { aal?: string } | undefined)?.aal === "aal2";
  const exigido =
    Boolean(congregacao?.exigir_2fa) && (pessoa?.designacao === "anciao" || (pessoa?.funcoes.length ?? 0) > 0);
  const restantes = cadastrado ? await codigosRestantes(userId) : 0;

  return (
    <section className="card space-y-4 rounded-3xl p-6">
      <TituloCartao icone={ShieldCheck}>Verificação em duas etapas</TituloCartao>
      <p className="text-base text-slate-500">
        Além da senha, você confirma o acesso com biometria ou senha do aparelho (passkey) ou com um código de 6 números
        de um app autenticador.{" "}
        {exigido
          ? "A sua congregação exige isso de você."
          : "É opcional, mas protege a sua conta; para anciãos e para a comissão de serviço o coordenador pode exigir."}
      </p>

      {cadastrado ? (
        <>
          <ul className="space-y-1 text-sm font-medium text-primaria-700">
            {passkeys > 0 && (
              <li className="flex items-center gap-2">
                <Fingerprint className="size-4" />
                {passkeys === 1 ? "1 passkey cadastrada" : `${passkeys} passkeys cadastradas`}
              </li>
            )}
            {temApp && (
              <li className="flex items-center gap-2">
                <Smartphone className="size-4" />
                App autenticador cadastrado
              </li>
            )}
            {!confirmado && (
              <li className="flex items-center gap-2 font-normal text-slate-500">
                <CircleCheck className="size-4" /> Ainda não confirmado nesta sessão.
              </li>
            )}
          </ul>
          {confirmado ? (
            <>
              <AdicionarFator temApp={temApp} />
              <GerarCodigos restantes={restantes} />
            </>
          ) : (
            <Link href="/2fa" className="btn-secondary w-fit">
              Confirmar agora
            </Link>
          )}
        </>
      ) : (
        <div className="rounded-2xl bg-slate-100 p-5">
          <Cadastro destino="/configuracoes" />
        </div>
      )}
    </section>
  );
}
