-- Busca diária de empresas (aplicada pelo Claude Code em 23/12/2026 no projeto daime-prospeccao).
-- 1) pg_cron + pg_net; 2) colunas consulta/auto em buscas; 3) robo_config (chave secreta, só o servidor lê);
-- 4) buscas_auto: 36 consultas × 7 cidades; 5) função disparar_busca_auto e agendamento 07:00–08:45 (Bahia).
create extension if not exists pg_cron;
create extension if not exists pg_net;

alter table public.buscas add column if not exists consulta text not null default '';
alter table public.buscas add column if not exists auto boolean not null default false;

create table if not exists public.robo_config (
  id int primary key default 1 check (id = 1),
  ativo boolean not null default true,
  buscas_por_dia int not null default 8 check (buscas_por_dia between 0 and 8),
  quantidade int not null default 15 check (quantidade between 1 and 30),
  segredo text not null default encode(extensions.gen_random_bytes(24), 'hex')
);
alter table public.robo_config enable row level security;
revoke all on public.robo_config from anon, authenticated;
insert into public.robo_config (id) values (1) on conflict (id) do nothing;

create table if not exists public.buscas_auto (
  id bigint generated always as identity primary key,
  area text not null, consulta text not null, cidade text not null, ordem int not null,
  ativo boolean not null default true, ultima timestamptz, encontradas int,
  unique (area, consulta, cidade)
);
alter table public.buscas_auto enable row level security;
create policy buscas_auto_dono on public.buscas_auto for all using ((select eh_dono())) with check ((select eh_dono()));

with consultas(area, ai, consulta, qi) as (values
  ('villas',1,'administradora de casas de temporada de luxo',1), ('villas',1,'aluguel de casas de temporada',2),
  ('pousadas',2,'pousada',1), ('pousadas',2,'hotel',2), ('pousadas',2,'resort',3),
  ('imoveis',3,'imobiliária',1), ('imoveis',3,'construtora incorporadora',2), ('imoveis',3,'loteamento condomínio',3),
  ('eventos',4,'assessoria de casamento',1), ('eventos',4,'espaço para eventos',2), ('eventos',4,'buffet e decoração de eventos',3),
  ('gastro',5,'restaurante',1), ('gastro',5,'beach club barraca de praia',2), ('gastro',5,'bar',3), ('gastro',5,'cafeteria',4),
  ('obras',6,'escritório de arquitetura',1), ('obras',6,'design de interiores',2), ('obras',6,'móveis planejados marcenaria',3),
  ('passeios',7,'passeio de lancha',1), ('passeios',7,'agência de turismo receptivo',2), ('passeios',7,'escola de surf kitesurf mergulho',3),
  ('marcas',8,'loja de roupas moda praia',1), ('marcas',8,'loja de decoração',2), ('marcas',8,'academia',3), ('marcas',8,'escola particular',4),
  ('marcas',8,'faculdade',5), ('marcas',8,'concessionária de veículos',6), ('marcas',8,'energia solar',7), ('marcas',8,'salão de beleza barbearia',8),
  ('marcas',8,'supermercado',9), ('marcas',8,'loja de materiais de construção',10),
  ('saude',9,'clínica médica',1), ('saude',9,'clínica odontológica',2), ('saude',9,'clínica de estética',3),
  ('saude',9,'fisioterapia e pilates',4), ('saude',9,'clínica veterinária',5)
), cidades(cidade, ci) as (values
  ('Porto Seguro',1), ('Trancoso',2), ('Arraial d''Ajuda',3), ('Eunápolis',4),
  ('Santa Cruz Cabrália',5), ('Coroa Vermelha',6), ('Caraíva',7)
)
insert into public.buscas_auto (area, consulta, cidade, ordem)
select area, consulta, cidade, row_number() over (order by qi, ci, ai) from consultas cross join cidades
on conflict (area, consulta, cidade) do nothing;

-- A chave anon é pública: serve só para passar pelo portão das Edge Functions. Quem autoriza é o x-robo.
create or replace function public.disparar_busca_auto() returns bigint
language sql security definer set search_path = public, extensions as $$
  select net.http_post(
    url := 'https://prrqshhnhvehvyafitax.supabase.co/functions/v1/prospectar',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer <chave anon do projeto>',
      'x-robo', (select segredo from public.robo_config where id = 1)),
    body := '{"auto":true}'::jsonb, timeout_milliseconds := 120000);
$$;
revoke all on function public.disparar_busca_auto() from public, anon, authenticated;

select cron.schedule('busca-diaria-prospeccao', '*/15 10-11 * * *', 'select public.disparar_busca_auto()');
