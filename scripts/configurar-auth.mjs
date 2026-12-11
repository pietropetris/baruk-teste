// Acerta no Supabase o endereço do app (Site URL e Redirect URLs do Auth), que
// os links de redefinição de senha usam. Opcional: roda no `prebuild` e só faz
// algo com SUPABASE_ACCESS_TOKEN (token pessoal do Supabase, em
// https://supabase.com/dashboard/account/tokens) e o endereço do app
// (BARUK_APP_URL ou, na Vercel, VERCEL_PROJECT_PRODUCTION_URL).
// Sem o token, não faz nada: ajuste à mão em Authentication → URL Configuration.
// Falha aqui só vira aviso, nunca derruba o build. Só em produção.

const log = (texto) => console.log(`[auth] ${texto}`);

async function main() {
  const token = process.env.SUPABASE_ACCESS_TOKEN?.trim();
  if (!token) return log("Sem SUPABASE_ACCESS_TOKEN: ajuste o Site URL no painel do Supabase (Authentication → URL Configuration).");
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return log("Fora da produção, ignorado.");

  const bruto = process.env.BARUK_APP_URL?.trim() || process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (!bruto) return log("Sem BARUK_APP_URL nem endereço da Vercel, ignorado.");
  const app = `https://${bruto.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;

  const ref = process.env.NEXT_PUBLIC_SUPABASE_URL?.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];
  if (!ref) return log("Não deu para descobrir o projeto a partir de NEXT_PUBLIC_SUPABASE_URL, ignorado.");

  const url = `https://api.supabase.com/v1/projects/${ref}/config/auth`;
  const cabecalho = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const atual = await fetch(url, { headers: cabecalho });
  if (!atual.ok) throw new Error(`consulta recusada (${atual.status})`);
  const config = await atual.json();

  const lista = String(config.uri_allow_list ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const liberado = `${app}/**`;
  if (config.site_url === app && lista.includes(liberado)) return log("Auth já aponta para o app.");
  if (!lista.includes(liberado)) lista.push(liberado);

  const resposta = await fetch(url, {
    method: "PATCH",
    headers: cabecalho,
    body: JSON.stringify({ site_url: app, uri_allow_list: lista.join(",") }),
  });
  if (!resposta.ok) throw new Error(`gravação recusada (${resposta.status})`);
  log(`Site URL e Redirect URLs ajustados para ${app}.`);
}

main().catch((erro) => log(`AVISO: não foi possível ajustar o Auth (${erro.message}). Faça no painel do Supabase.`));
