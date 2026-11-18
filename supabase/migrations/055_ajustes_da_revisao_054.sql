-- =====================================================================
-- 055: Ajustes da revisão da 054
--   * designar_territorio recusa saída anulada na semana (visita, congresso, assembleia) ou avulsa
--     de outra data: sem isso nascia designação fantasma que reserva quadra.
--   * saidas_campo.data limitada a 2000-01-01…2100-12-31.
--   * Efeito retroativo (a documentar): se a semana virar visita ou congresso depois de registros
--     feitos, sou_dirigente deixa de valer para a saída anulada dessa semana (só restringe acesso).
-- =====================================================================

alter table public.saidas_campo drop constraint if exists saidas_campo_data_check;
alter table public.saidas_campo add constraint saidas_campo_data_check
  check (data is null or (data between date '2000-01-01' and date '2100-12-31'
         and extract(isodow from data) = dia_semana and local <> 'alternado'));

create or replace function public.designar_territorio(
  saida bigint, semana_ref date, territorio uuid, divisao uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  tipo_local text;
  grupo_da_saida bigint;
  alvo_territorio uuid := territorio;
  alvo_divisao uuid := divisao;
  foi_automatica boolean := false;
begin
  if c is null or not public.pode_designar_territorio(c) then
    raise exception 'Você não pode designar territórios.' using errcode = 'insufficient_privilege';
  end if;
  if extract(isodow from semana_ref) <> 1 then
    raise exception 'Semana inválida.';
  end if;
  select s.grupo_id into grupo_da_saida from public.saidas_campo s where s.id = saida and s.congregacao_id = c;
  if not found then
    raise exception 'Saída de campo não encontrada.';
  end if;
  if not coalesce(public.saida_vale_na_semana(saida, semana_ref), false) then
    raise exception 'Esta saída não acontece nesta semana (anulada por evento ou avulsa de outra data).';
  end if;

  -- Uma designação por vez em cada congregação (evita duas saídas na mesma quadra).
  perform 1 from public.congregacoes g where g.id = c for update;
  perform public.fechar_ciclos_completos(c);

  if exists (select 1 from public.territorio_trabalhos w where w.saida_id = saida and w.semana = semana_ref) then
    raise exception 'Esta saída já tem trabalho registrado nesta semana; não dá para mudar o território.';
  end if;
  if territorio is null and divisao is not null then
    raise exception 'Escolha o território da quadra.';
  end if;

  if alvo_territorio is null then
    tipo_local := public.local_da_saida(saida, semana_ref);
    select p.territorio_id, p.divisao_id into alvo_territorio, alvo_divisao
    from public.proxima_unidade(c, tipo_local, saida, semana_ref, grupo_da_saida) p;
    if alvo_territorio is null then
      raise exception 'Não há % disponível: cadastre territórios % ou aguarde os trabalhos registrados.',
        'território', case tipo_local when 'rural' then 'rurais' else 'urbanos' end;
    end if;
    foi_automatica := true;
  else
    if not exists (select 1 from public.territorios t where t.id = alvo_territorio and t.congregacao_id = c) then
      raise exception 'Território não encontrado.';
    end if;
    if grupo_da_saida is not null and exists (
      select 1 from public.territorios t
      where t.id = alvo_territorio and t.grupo_id is not null and t.grupo_id <> grupo_da_saida
    ) then
      raise exception 'Este território é de outro grupo de campo.';
    end if;
    if alvo_divisao is not null and not exists (
      select 1 from public.territorio_divisoes d where d.id = alvo_divisao and d.territorio_id = alvo_territorio
    ) then
      raise exception 'A quadra não pertence a este território.';
    end if;
  end if;

  insert into public.territorio_designacoes
    (saida_id, semana, congregacao_id, territorio_id, divisao_id, automatica, designado_por)
  values (saida, semana_ref, c, alvo_territorio, alvo_divisao, foi_automatica, auth.uid())
  on conflict (saida_id, semana) do update
    set territorio_id = excluded.territorio_id,
        divisao_id = excluded.divisao_id,
        automatica = excluded.automatica,
        designado_por = excluded.designado_por,
        criado_em = now();

  return jsonb_build_object('territorio_id', alvo_territorio, 'divisao_id', alvo_divisao, 'automatica', foi_automatica);
end;
$$;

revoke execute on function public.designar_territorio(bigint, date, uuid, uuid) from public, anon;
grant execute on function public.designar_territorio(bigint, date, uuid, uuid) to authenticated;
