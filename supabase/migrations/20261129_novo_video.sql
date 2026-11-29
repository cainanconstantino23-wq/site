-- Vídeos dentro da casa (29/11/2026): a tarefa é da casa, e cada casa tem vários Reels e Pílulas.
-- Cada vídeo continua sendo uma linha de tarefas (com as próprias versões, comentários e aprovação);
-- os vídeos da mesma casa se juntam pela pasta do Drive. O editor cria um vídeo novo a partir de outro
-- da mesma casa, que empresta a casa, o prazo e as instruções.
create or replace function public.novo_video(p_tarefa bigint, p_tipo text)
returns bigint language plpgsql security definer set search_path to '' as $$
declare quem text := public.papel(); base public.tarefas; novo bigint;
begin
  if quem is null then raise exception 'sem acesso'; end if;
  if quem = 'editor' and p_tipo not in ('Reels', 'Pílula') then raise exception 'tipo inválido'; end if;
  if p_tipo not in ('Reels', 'Pílula', 'Tour', 'Carrossel', 'Outro') then raise exception 'tipo inválido'; end if;
  select * into base from public.tarefas where id = p_tarefa;
  if not found then raise exception 'tarefa não encontrada'; end if;
  insert into public.tarefas (casa_pasta_id, casa_nome, tipo, prazo, instrucoes)
    values (base.casa_pasta_id, base.casa_nome, p_tipo, base.prazo, base.instrucoes)
    returning id into novo;
  return novo;
end; $$;

revoke all on function public.novo_video(bigint, text) from public, anon;
grant execute on function public.novo_video(bigint, text) to authenticated;
