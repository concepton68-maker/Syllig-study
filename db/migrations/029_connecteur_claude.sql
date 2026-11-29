-- Connecteur Claude (MCP) pour la rédaction des cours (décision du propriétaire, 29/11/2026).
-- OAuth 2.1 : clients inscrits (claude.ai), codes d'autorisation (PKCE), jetons d'accès et de renouvellement (stockés hachés).
create table if not exists oauth_clients (
  client_id     text primary key,
  client_name   text not null default '',
  redirect_uris text[] not null,
  created_at    timestamptz not null default now()
);
create table if not exists oauth_codes (
  code_hash      text primary key,
  client_id      text not null references oauth_clients(client_id) on delete cascade,
  user_id        uuid not null references users(id) on delete cascade,
  redirect_uri   text not null,
  code_challenge text not null,
  expires_at     timestamptz not null,
  used_at        timestamptz
);
create table if not exists oauth_tokens (
  token_hash   text primary key,
  kind         text not null check (kind in ('access', 'refresh')),
  client_id    text not null references oauth_clients(client_id) on delete cascade,
  user_id      uuid not null references users(id) on delete cascade,
  expires_at   timestamptz not null,
  revoked_at   timestamptz,
  last_used_at timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists oauth_tokens_user on oauth_tokens (user_id, created_at desc);
-- parties d'un cours déposées par Claude, assemblées puis vérifiées avant de créer le brouillon
create table if not exists mcp_parts (
  course_id  int not null references courses(id) on delete cascade,
  part       text not null check (part in ('lecon', 'exercices', 'evaluation')),
  content    jsonb not null,
  user_id    uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (course_id, part)
);
-- ce que Claude a fait par le connecteur (affiché dans Contenu › IA)
create table if not exists mcp_log (
  id        bigserial primary key,
  user_id   uuid references users(id) on delete set null,
  tool      text not null,
  course_id int references courses(id) on delete set null,
  ok        boolean not null,
  detail    text not null default '',
  at        timestamptz not null default now()
);
