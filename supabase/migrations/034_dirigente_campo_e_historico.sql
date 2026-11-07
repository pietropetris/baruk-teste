-- =====================================================================
-- 034: Dirigente de campo, visualização dos territórios e histórico
--   * "Dirigente de campo" por pessoa (dirigentes_campo_opcoes): por padrão
--     todo irmão batizado, menos quem é "idoso ou limitado"; repreendido e
--     não habilitado nunca. A tabela guarda só a exceção (sem linha = segue o
--     padrão), então mudar sexo, batismo ou situação muda o resultado sozinho.
--     Só o secretário define (definir_dirigente_campo); pessoa_apta ganha a
--     regra 'dirigente_campo', usada pelas triggers de dirigente da saída.
--     Quem deixa de ser dirigente sai das saídas desta semana em diante.
--   * Visualização dos territórios (ve_territorios_da): comissão e servo de
--     territórios (editam), dirigentes de campo e superintendentes de grupo
--     (só veem: mapa, quadras, casas e histórico). As funções de leitura
--     passam a aceitá-los; observações das casas e quadras só vão para quem
--     cuida dos territórios. Gravar continua só para quem edita.
--   * "Não visitar" pelos superintendentes de grupo (e SS e servo de
--     territórios) sem editar a casa: definir_nao_visitar.
--   * Histórico (historico_territorio): quem vê só recebe o que foi concluído,
--     com a data e a unidade, sem nome; quem edita recebe o registro completo
--     (dirigente, saída, motivo, contagens). O filtro é feito no banco.
--   Decisões em docs/territorios.md.
-- =====================================================================

-- Exceção do dirigente de campo ----------------------------------------------------
create table if not exists public.dirigentes_campo_opcoes (
  pessoa_id uuid primary key references public.pessoas (id) on delete cascade,
  ativo     boolean not null
);

alter table public.dirigentes_campo_opcoes enable row level security;
revoke all on public.dirigentes_campo_opcoes from anon, authenticated;

-- Quem pode cada designação: nova regra 'dirigente_campo' (a 027 mais um caso).
create or replace function public.pessoa_apta(congregacao integer, alvo uuid, regra text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pessoas p
    where p.id = alvo
      and p.congregacao_id = congregacao
      and p.ativo
      and not exists (
        select 1 from public.situacoes_partes s
        where s.pessoa_id = p.id and s.situacao in ('nao_habilitado', 'repreendido')
      )
      and case regra
        when 'qualquer' then true
        when 'homem' then p.sexo = 'masculino' or p.designacao <> 'publicador'
        when 'batizado' then
          p.data_batismo is not null or p.designacao <> 'publicador'
          or p.pioneiro_regular or p.pioneiro_especial or p.missionario_campo
        when 'homem_batizado' then
          (p.sexo = 'masculino' or p.designacao <> 'publicador')
          and (p.data_batismo is not null or p.designacao <> 'publicador'
               or p.pioneiro_regular or p.pioneiro_especial or p.missionario_campo)
        when 'dirigente_campo' then
          (p.sexo = 'masculino' or p.designacao <> 'publicador')
          and (p.data_batismo is not null or p.designacao <> 'publicador'
               or p.pioneiro_regular or p.pioneiro_especial or p.missionario_campo)
          and coalesce(
                (select o.ativo from public.dirigentes_campo_opcoes o where o.pessoa_id = p.id),
                not exists (
                  select 1 from public.situacoes_partes s
                  where s.pessoa_id = p.id and s.situacao = 'limitado'
                ))
        when 'servo_anciao' then p.designacao in ('servo_ministerial', 'anciao')
        when 'anciao' then p.designacao = 'anciao'
        else false
      end
  );
$$;

revoke execute on function public.pessoa_apta(integer, uuid, text) from public, anon, authenticated;

-- A pessoa é dirigente de campo (já com o padrão e as exceções)?
create or replace function public.dirigente_campo_efetivo(alvo uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select public.pessoa_apta(p.congregacao_id, p.id, 'dirigente_campo') from public.pessoas p where p.id = alvo),
    false);
$$;

revoke execute on function public.dirigente_campo_efetivo(uuid) from public, anon, authenticated;

-- Tira a pessoa das saídas desta semana em diante (dirigente da semana e fixo).
create or replace function public.limpar_dirigencias_campo(alvo uuid, congregacao integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.designacoes_campo
  set dirigente_id = null
  where congregacao_id = congregacao and dirigente_id = alvo and semana >= public.segunda_br();
  update public.saidas_campo
  set dirigente_fixo_id = null
  where congregacao_id = congregacao and dirigente_fixo_id = alvo;
$$;

revoke execute on function public.limpar_dirigencias_campo(uuid, integer) from public, anon, authenticated;

-- Para a ficha: valor atual, se o secretário pode mudar e o porquê de não poder.
create or replace function public.situacao_dirigente_campo(alvo uuid)
returns table (efetivo boolean, editavel boolean, motivo text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.pessoas%rowtype;
  base boolean;
begin
  select * into p from public.pessoas x where x.id = alvo;
  if not found or not public.secretario_da(p.congregacao_id) then
    raise exception 'Apenas o secretário vê esta configuração.' using errcode = 'insufficient_privilege';
  end if;
  base := public.pessoa_apta(p.congregacao_id, p.id, 'homem_batizado');
  return query select
    public.dirigente_campo_efetivo(alvo),
    base,
    case
      when base then null
      when not p.ativo then 'Cadastro desativado.'
      when exists (
        select 1 from public.situacoes_partes s
        where s.pessoa_id = p.id and s.situacao in ('nao_habilitado', 'repreendido')
      ) then 'Pela situação para partes (não habilitado ou repreendido).'
      else 'Só irmãos batizados.'
    end;
end;
$$;

revoke execute on function public.situacao_dirigente_campo(uuid) from public, anon;
grant execute on function public.situacao_dirigente_campo(uuid) to authenticated;

-- Liga ou desliga o dirigente de campo. Só o secretário. O padrão não grava linha.
create or replace function public.definir_dirigente_campo(alvo uuid, novo boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pessoas%rowtype;
  padrao boolean;
begin
  select * into p from public.pessoas x where x.id = alvo;
  if not found or not public.secretario_da(p.congregacao_id) then
    raise exception 'Apenas o secretário define o dirigente de campo.' using errcode = 'insufficient_privilege';
  end if;
  if novo is null then
    raise exception 'Valor inválido.';
  end if;
  if novo and not public.pessoa_apta(p.congregacao_id, p.id, 'homem_batizado') then
    raise exception 'Esta pessoa não pode ser dirigente de campo (precisa ser irmão batizado, habilitado para partes).';
  end if;

  padrao := not exists (
    select 1 from public.situacoes_partes s where s.pessoa_id = p.id and s.situacao = 'limitado'
  );
  if novo = padrao then
    delete from public.dirigentes_campo_opcoes where pessoa_id = alvo;
  else
    insert into public.dirigentes_campo_opcoes (pessoa_id, ativo) values (alvo, novo)
    on conflict (pessoa_id) do update set ativo = excluded.ativo;
  end if;

  if not public.dirigente_campo_efetivo(alvo) then
    perform public.limpar_dirigencias_campo(alvo, p.congregacao_id);
  end if;
end;
$$;

revoke execute on function public.definir_dirigente_campo(uuid, boolean) from public, anon;
grant execute on function public.definir_dirigente_campo(uuid, boolean) to authenticated;

-- A 027 mais a limpeza: "limitado" pode tirar a pessoa de dirigente de campo.
create or replace function public.definir_situacao_partes(alvo uuid, nova_situacao text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer;
begin
  select congregacao_id into congregacao from public.pessoas where id = alvo;
  if congregacao is null or not public.secretario_da(congregacao) then
    raise exception 'Apenas o secretário define a situação para partes.' using errcode = 'insufficient_privilege';
  end if;
  if nova_situacao is null or nova_situacao = 'normal' then
    delete from public.situacoes_partes where pessoa_id = alvo;
  elsif nova_situacao in ('limitado', 'nao_habilitado', 'repreendido') then
    insert into public.situacoes_partes (pessoa_id, situacao) values (alvo, nova_situacao)
    on conflict (pessoa_id) do update set situacao = excluded.situacao, atualizado_em = now();
    -- Quem deixa de receber partes sai das designações desta semana em
    -- diante (senão, editar essas semanas daria erro).
    if nova_situacao in ('nao_habilitado', 'repreendido') then
      delete from public.partes_reuniao
      where congregacao_id = congregacao and secao = 'apoio' and designado_id = alvo
        and semana >= public.segunda_br();
      update public.partes_reuniao set designado_id = null
      where congregacao_id = congregacao and designado_id = alvo
        and semana >= public.segunda_br();
      update public.partes_reuniao set ajudante_id = null
      where congregacao_id = congregacao and ajudante_id = alvo
        and semana >= public.segunda_br();
    end if;
  else
    raise exception 'Situação inválida.';
  end if;

  -- Deixou de ser dirigente de campo (não habilitado, repreendido ou limitado
  -- sem exceção): sai das saídas desta semana em diante.
  if not public.dirigente_campo_efetivo(alvo) then
    perform public.limpar_dirigencias_campo(alvo, congregacao);
  end if;
end;
$$;

revoke execute on function public.definir_situacao_partes(uuid, text) from public, anon;
grant execute on function public.definir_situacao_partes(uuid, text) to authenticated;

-- Dirigentes das saídas: agora "dirigente de campo" (a 025 com a nova regra).
create or replace function public.validar_saida_campo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.dirigente_fixo_id is not null
     and (tg_op = 'INSERT'
          or (new.dirigente_fixo_id, new.congregacao_id) is distinct from (old.dirigente_fixo_id, old.congregacao_id))
     and not public.pessoa_apta(new.congregacao_id, new.dirigente_fixo_id, 'dirigente_campo') then
    raise exception 'O dirigente precisa ser um irmão batizado habilitado como dirigente de campo.';
  end if;
  if new.local <> 'alternado' then
    new.alternancia_inicio := null;
    new.alternancia_local := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_saida_campo() from public, anon, authenticated;

create or replace function public.validar_designacao_campo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.saidas_campo where id = new.saida_id and congregacao_id = new.congregacao_id) then
    raise exception 'Saída de campo inválida.';
  end if;
  -- Só valida quando o dirigente muda: salvar a semana inteira (upsert) não pode
  -- travar por alguém que deixou de ser dirigente depois de designado.
  if new.dirigente_id is not null
     and (
       (tg_op = 'INSERT' and not exists (
          select 1 from public.designacoes_campo d where d.saida_id = new.saida_id and d.semana = new.semana))
       or (tg_op = 'UPDATE'
           and (new.dirigente_id, new.congregacao_id, new.saida_id)
               is distinct from (old.dirigente_id, old.congregacao_id, old.saida_id))
     )
     and not public.pessoa_apta(new.congregacao_id, new.dirigente_id, 'dirigente_campo') then
    raise exception 'O dirigente precisa ser um irmão batizado habilitado como dirigente de campo.';
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_designacao_campo() from public, anon, authenticated;

-- Limpeza única: quem hoje é dirigente designado mas não é mais dirigente de
-- campo (ex.: idoso ou limitado) sai das saídas desta semana em diante; do
-- contrário a semana inteira deixaria de salvar.
update public.designacoes_campo d
set dirigente_id = null
where d.dirigente_id is not null and d.semana >= public.segunda_br()
  and not public.dirigente_campo_efetivo(d.dirigente_id);

update public.saidas_campo s
set dirigente_fixo_id = null
where s.dirigente_fixo_id is not null
  and not public.dirigente_campo_efetivo(s.dirigente_fixo_id);

-- Pessoas para as designações: a 027 mais dirigente_campo (só para quem edita).
drop function if exists public.pessoas_designaveis();
create function public.pessoas_designaveis()
returns table (
  id uuid, nome text, homem boolean, batizado boolean, designacao text, ativo boolean,
  sexo text, familia_id bigint, pode_partes boolean, limitado boolean, dirigente_campo boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with editor as (
    select cardinality(public.minhas_areas_designacoes()) > 0 as pode
  )
  select p.id, p.nome,
         case when e.pode then coalesce(p.sexo = 'masculino', false) or p.designacao <> 'publicador' end,
         case when e.pode then p.data_batismo is not null or p.designacao <> 'publicador'
           or p.pioneiro_regular or p.pioneiro_especial or p.missionario_campo end,
         case when e.pode then p.designacao end,
         p.ativo,
         case when e.pode then coalesce(p.sexo, case when p.designacao <> 'publicador' then 'masculino' end) end,
         case when e.pode then fm.familia_id end,
         case when e.pode then coalesce(s.situacao not in ('nao_habilitado', 'repreendido'), true) end,
         case when e.pode then coalesce(s.situacao = 'limitado', false) end,
         case when e.pode then public.dirigente_campo_efetivo(p.id) end
  from public.pessoas p
  cross join editor e
  left join public.familias_membros fm on fm.pessoa_id = p.id
  left join public.situacoes_partes s on s.pessoa_id = p.id
  where p.congregacao_id = (select public.minha_congregacao_id())
  order by p.nome;
$$;

revoke execute on function public.pessoas_designaveis() from public, anon;
grant execute on function public.pessoas_designaveis() to authenticated;

-- Visualização dos territórios -----------------------------------------------------

-- O usuário atual é superintendente de algum grupo desta congregação?
create or replace function public.sou_sg_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.grupos g
    join public.pessoas p on p.id = g.superintendente_id
    where g.congregacao_id = congregacao
      and p.usuario_id = (select auth.uid())
      and p.ativo
  );
$$;

revoke execute on function public.sou_sg_da(integer) from public, anon, authenticated;

-- Vê os territórios: quem cuida deles (edita), dirigentes de campo e SGs (só veem).
create or replace function public.ve_territorios_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.cuida_territorios_da(congregacao)
    or (
      congregacao = public.minha_congregacao_id()
      and (
        public.sou_sg_da(congregacao)
        or public.dirigente_campo_efetivo(public.minha_pessoa_id())
      )
    );
$$;

revoke execute on function public.ve_territorios_da(integer) from public, anon, authenticated;

-- O território é desta congregação e o usuário pode vê-lo?
create or replace function public.pode_ver_territorio(territorio uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.territorios t
    where t.id = territorio
      and t.congregacao_id = public.minha_congregacao_id()
      and public.ve_territorios_da(t.congregacao_id)
  );
$$;

revoke execute on function public.pode_ver_territorio(uuid) from public, anon, authenticated;

-- Para a tela (menu e página): o usuário atual vê os territórios?
create or replace function public.posso_ver_territorios()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.ve_territorios_da(public.minha_congregacao_id()), false);
$$;

revoke execute on function public.posso_ver_territorios() from public, anon;
grant execute on function public.posso_ver_territorios() to authenticated;

-- Territórios no mapa (a 028; quem só vê não recebe as observações).
create or replace function public.territorios_mapa()
returns table (
  id uuid,
  numero text,
  nome text,
  tipo text,
  observacoes text,
  limite jsonb,
  area_m2 double precision,
  atualizado_em timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
begin
  if congregacao is null or not public.ve_territorios_da(congregacao) then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;

  return query
  select t.id, t.numero, t.nome, t.tipo,
         case when public.cuida_territorios_da(congregacao) then t.observacoes end,
         extensions.st_asgeojson(t.limite, 7)::jsonb,
         extensions.st_area(t.limite::extensions.geography),
         t.atualizado_em
  from public.territorios t
  where t.congregacao_id = congregacao
  order by length(t.numero), t.numero;
end;
$$;

revoke execute on function public.territorios_mapa() from public, anon;
grant execute on function public.territorios_mapa() to authenticated;

-- Casas (a 032; leitura para quem vê, observações só para quem cuida).
create or replace function public.imoveis_do_territorio(territorio uuid)
returns table (
  id uuid,
  contorno jsonb,
  origem text,
  numero text,
  observacoes text,
  nao_visitar boolean,
  divisao_id uuid,
  tipo text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.pode_ver_territorio(territorio) then
    raise exception 'Você não tem acesso a este território.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select i.id, extensions.st_asgeojson(i.contorno, 7)::jsonb, i.origem, i.numero,
         case when public.cuida_territorios_da(public.minha_congregacao_id()) then i.observacoes end,
         i.nao_visitar, i.divisao_id, i.tipo
  from public.territorio_imoveis i
  where i.territorio_id = territorio
  order by i.criado_em, i.id;
end;
$$;

revoke execute on function public.imoveis_do_territorio(uuid) from public, anon;
grant execute on function public.imoveis_do_territorio(uuid) to authenticated;

-- Quadras e partes (a 031; leitura para quem vê, observações só para quem cuida).
create or replace function public.divisoes_do_territorio(territorio uuid)
returns table (
  id uuid,
  nome text,
  ordem integer,
  contorno jsonb,
  observacoes text,
  casas integer,
  area_m2 double precision
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.pode_ver_territorio(territorio) then
    raise exception 'Você não tem acesso a este território.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select d.id, d.nome, d.ordem, extensions.st_asgeojson(d.contorno, 7)::jsonb,
         case when public.cuida_territorios_da(public.minha_congregacao_id()) then d.observacoes end,
         (select count(*)::integer from public.territorio_imoveis i where i.divisao_id = d.id),
         extensions.st_area(d.contorno::extensions.geography)
  from public.territorio_divisoes d
  where d.territorio_id = territorio
  order by d.ordem, d.id;
end;
$$;

revoke execute on function public.divisoes_do_territorio(uuid) from public, anon;
grant execute on function public.divisoes_do_territorio(uuid) to authenticated;

-- Contagem de casas por território (a 030, para quem vê).
create or replace function public.contagem_imoveis()
returns table (territorio_id uuid, casas integer, nao_visitar integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
begin
  if congregacao is null or not public.ve_territorios_da(congregacao) then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select i.territorio_id, count(*)::integer, count(*) filter (where i.nao_visitar)::integer
  from public.territorio_imoveis i
  join public.territorios t on t.id = i.territorio_id
  where t.congregacao_id = congregacao
  group by i.territorio_id;
end;
$$;

revoke execute on function public.contagem_imoveis() from public, anon;
grant execute on function public.contagem_imoveis() to authenticated;

-- "Não visitar" sem editar a casa: superintendente de serviço, servo de
-- territórios e superintendentes de grupo.
create or replace function public.definir_nao_visitar(imovel uuid, valor boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
begin
  if congregacao is null or valor is null or not public.pode_marcar_nao_visitar(congregacao) then
    raise exception 'Só o superintendente de serviço, o servo de territórios e os superintendentes de grupo marcam "não visitar".'
      using errcode = 'insufficient_privilege';
  end if;
  update public.territorio_imoveis i
  set nao_visitar = valor, atualizado_em = now(), atualizado_por = auth.uid()
  from public.territorios t
  where i.id = imovel and t.id = i.territorio_id and t.congregacao_id = congregacao;
  if not found then
    raise exception 'Casa não encontrada.';
  end if;
end;
$$;

revoke execute on function public.definir_nao_visitar(uuid, boolean) from public, anon;
grant execute on function public.definir_nao_visitar(uuid, boolean) to authenticated;

-- Histórico do território. Quem só vê recebe os trabalhos concluídos (data e
-- unidade); os demais campos vêm nulos. Quem cuida dos territórios recebe tudo.
create or replace function public.historico_territorio(territorio uuid)
returns table (
  data date,
  unidade text,
  concluida boolean,
  diferente boolean,
  dirigente text,
  motivo text,
  feitas integer,
  nao_encontradas integer,
  saida_dia smallint,
  saida_horario time
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  completo boolean;
begin
  if not public.pode_ver_territorio(territorio) then
    raise exception 'Você não tem acesso a este território.' using errcode = 'insufficient_privilege';
  end if;
  completo := public.cuida_territorios_da(public.minha_congregacao_id());

  return query
  select w.semana + (coalesce(s.dia_semana, 1) - 1),
         case when w.territorio_inteiro then 'Território inteiro' else coalesce(v.nome, '(quadra excluída)') end,
         w.concluida,
         case when completo then w.diferente end,
         case when completo then p.nome end,
         case when completo then w.motivo end,
         case when completo then (select count(*)::integer from public.territorio_trabalho_casas k
                                  where k.trabalho_id = w.id and k.estado = 'feito') end,
         case when completo then (select count(*)::integer from public.territorio_trabalho_casas k
                                  where k.trabalho_id = w.id and k.estado = 'nao_encontrado') end,
         case when completo then s.dia_semana end,
         case when completo then s.horario end
  from public.territorio_trabalhos w
  left join public.saidas_campo s on s.id = w.saida_id
  left join public.territorio_divisoes v on v.id = w.divisao_id
  left join public.pessoas p on p.id = w.dirigente_id
  where w.territorio_id = territorio
    and (completo or w.concluida)
  order by w.semana desc, w.criado_em desc
  limit 300;
end;
$$;

revoke execute on function public.historico_territorio(uuid) from public, anon;
grant execute on function public.historico_territorio(uuid) to authenticated;
