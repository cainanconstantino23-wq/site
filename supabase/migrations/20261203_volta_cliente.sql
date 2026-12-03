-- Voltou da cliente (03/12/2026): vídeo que a cliente devolveu para alteração. Fica numa seção
-- própria e nunca conta no contrato (6 Reels + 8 Pílulas). Dono e editor podem criar:
--  · criar_retorno: vídeo entregue antes do sistema (escolhe casa, tipo, pedido, prazo);
--  · retorno_de: a partir de um vídeo aprovado no sistema (fica ligado ao original).
alter table public.tarefas add column if not exists retorno_cliente boolean not null default false;
alter table public.tarefas add column if not exists origem_id bigint references public.tarefas(id) on delete set null;
alter table public.tarefas add column if not exists entregue_em text
  check (entregue_em ~ '^\d{4}-(0[1-9]|1[0-2])$');

create or replace function public.criar_retorno(p_casa_pasta_id text, p_casa_nome text, p_tipo text, p_pedido text, p_prazo date, p_entregue_em text)
returns bigint language plpgsql security definer set search_path to '' as $$
declare quem text := public.papel(); novo bigint;
begin
  if quem is null then raise exception 'sem acesso'; end if;
  if quem = 'editor' and p_tipo not in ('Reels', 'Pílula') then raise exception 'tipo inválido'; end if;
  if p_tipo not in ('Reels', 'Pílula', 'Tour', 'Carrossel', 'Outro') then raise exception 'tipo inválido'; end if;
  if coalesce(btrim(p_casa_nome), '') = '' then raise exception 'escolha a casa'; end if;
  if coalesce(btrim(p_pedido), '') = '' then raise exception 'escreva o que a cliente pediu'; end if;
  insert into public.tarefas (casa_pasta_id, casa_nome, tipo, prazo, instrucoes, retorno_cliente, entregue_em)
    values (nullif(p_casa_pasta_id, ''), btrim(p_casa_nome), p_tipo, p_prazo, btrim(p_pedido), true, nullif(p_entregue_em, ''))
    returning id into novo;
  return novo;
end; $$;

create or replace function public.retorno_de(p_tarefa bigint, p_pedido text, p_prazo date)
returns bigint language plpgsql security definer set search_path to '' as $$
declare quem text := public.papel(); base public.tarefas; novo bigint; aprovada timestamptz;
begin
  if quem is null then raise exception 'sem acesso'; end if;
  if coalesce(btrim(p_pedido), '') = '' then raise exception 'escreva o que a cliente pediu'; end if;
  select * into base from public.tarefas where id = p_tarefa;
  if not found then raise exception 'tarefa não encontrada'; end if;
  if base.status <> 'aprovado' then raise exception 'o vídeo ainda não foi aprovado'; end if;
  select max(e.criado_em) into aprovada from public.eventos e where e.tarefa_id = base.id and e.tipo = 'aprovada';
  insert into public.tarefas (casa_pasta_id, casa_nome, tipo, prazo, instrucoes, retorno_cliente, origem_id, entregue_em)
    values (base.casa_pasta_id, base.casa_nome, base.tipo, p_prazo, btrim(p_pedido), true, base.id,
            to_char(coalesce(aprovada, base.atualizada_em) at time zone 'America/Bahia', 'YYYY-MM'))
    returning id into novo;
  return novo;
end; $$;

revoke all on function public.criar_retorno(text, text, text, text, date, text) from public, anon;
grant execute on function public.criar_retorno(text, text, text, text, date, text) to authenticated;
revoke all on function public.retorno_de(bigint, text, date) from public, anon;
grant execute on function public.retorno_de(bigint, text, date) to authenticated;
