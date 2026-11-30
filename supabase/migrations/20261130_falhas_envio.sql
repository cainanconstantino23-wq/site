-- Falhas no envio de versões (R2): guarda o motivo para o dono ver o que aconteceu no computador do editor.
create table if not exists public.falhas_envio (
  id bigint generated always as identity primary key,
  tarefa_id bigint references public.tarefas(id) on delete cascade,
  autor text not null default '',
  arquivo text not null default '',
  tamanho bigint,
  enviado bigint,            -- quantos bytes o navegador tinha mandado quando parou
  etapa text not null,       -- preparar | enviar | confirmar | registrar
  erro text not null default '',
  http int,                  -- status devolvido (0 = conexão caiu/bloqueada)
  navegador text not null default '',
  criado_em timestamptz not null default now()
);
alter table public.falhas_envio enable row level security;
create policy falhas_envio_ver on public.falhas_envio for select using ((select public.eh_dono()));

create or replace function public.registrar_falha_envio(p_tarefa bigint, p_arquivo text, p_tamanho bigint, p_enviado bigint,
  p_etapa text, p_erro text, p_http int, p_navegador text)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if public.papel() is null then raise exception 'sem acesso'; end if;
  insert into public.falhas_envio (tarefa_id, autor, arquivo, tamanho, enviado, etapa, erro, http, navegador)
  values (p_tarefa, public.nome_atual(), left(coalesce(p_arquivo, ''), 300), p_tamanho, p_enviado,
    left(coalesce(p_etapa, ''), 20), left(coalesce(p_erro, ''), 500), p_http, left(coalesce(p_navegador, ''), 300));
end; $$;
revoke all on function public.registrar_falha_envio(bigint, text, bigint, bigint, text, text, int, text) from public, anon;
grant execute on function public.registrar_falha_envio(bigint, text, bigint, bigint, text, text, int, text) to authenticated;
