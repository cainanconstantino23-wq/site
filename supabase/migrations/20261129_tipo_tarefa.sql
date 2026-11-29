-- Tipo do vídeo (29/11/2026): o editor (Rafael) e o dono escolhem se a tarefa é Reels ou Pílula.
-- O contrato mensal é de 6 Reels + 8 Pílulas; o tipo decide em qual barra o vídeo conta.
-- O editor não escreve direto em tarefas (RLS), então passa por esta função.
create or replace function public.mudar_tipo(p_tarefa bigint, p_tipo text)
returns void language plpgsql security definer set search_path to '' as $$
declare quem text := public.papel();
begin
  if quem is null then raise exception 'sem acesso'; end if;
  if quem = 'editor' and p_tipo not in ('Reels', 'Pílula') then raise exception 'tipo inválido'; end if;
  if p_tipo not in ('Reels', 'Pílula', 'Tour', 'Carrossel', 'Outro') then raise exception 'tipo inválido'; end if;
  update public.tarefas set tipo = p_tipo where id = p_tarefa;
  if not found then raise exception 'tarefa não encontrada'; end if;
end; $$;

revoke all on function public.mudar_tipo(bigint, text) from public, anon;
grant execute on function public.mudar_tipo(bigint, text) to authenticated;
