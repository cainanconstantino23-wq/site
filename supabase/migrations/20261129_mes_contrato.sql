-- Mês do contrato (29/11/2026): cada vídeo conta num mês do contrato (6 Reels + 8 Pílulas).
-- Novo vídeo conta no mês atual; o dono pode passar vídeos para os meses seguintes.
alter table public.tarefas add column if not exists mes_contrato text
  check (mes_contrato ~ '^\d{4}-(0[1-9]|1[0-2])$');

-- vídeos que já existem: aprovados contam no mês da aprovação; os outros, no mês atual
update public.tarefas t set mes_contrato = coalesce(
    (select to_char(max(e.criado_em) at time zone 'America/Bahia', 'YYYY-MM') from public.eventos e
      where e.tarefa_id = t.id and e.tipo = 'aprovada' and t.status = 'aprovado'),
    to_char(now() at time zone 'America/Bahia', 'YYYY-MM'))
  where mes_contrato is null;

alter table public.tarefas alter column mes_contrato set default to_char(now() at time zone 'America/Bahia', 'YYYY-MM');
alter table public.tarefas alter column mes_contrato set not null;

-- vídeo novo da casa (feito pelo editor) conta no mesmo mês do vídeo de onde saiu
create or replace function public.novo_video(p_tarefa bigint, p_tipo text)
returns bigint language plpgsql security definer set search_path to '' as $$
declare quem text := public.papel(); base public.tarefas; novo bigint;
begin
  if quem is null then raise exception 'sem acesso'; end if;
  if quem = 'editor' and p_tipo not in ('Reels', 'Pílula') then raise exception 'tipo inválido'; end if;
  if p_tipo not in ('Reels', 'Pílula', 'Tour', 'Carrossel', 'Outro') then raise exception 'tipo inválido'; end if;
  select * into base from public.tarefas where id = p_tarefa;
  if not found then raise exception 'tarefa não encontrada'; end if;
  insert into public.tarefas (casa_pasta_id, casa_nome, tipo, prazo, instrucoes, mes_contrato)
    values (base.casa_pasta_id, base.casa_nome, p_tipo, base.prazo, base.instrucoes, base.mes_contrato)
    returning id into novo;
  return novo;
end; $$;
