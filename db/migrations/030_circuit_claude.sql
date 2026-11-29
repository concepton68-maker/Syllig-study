-- Circuit automatique des cours par Claude (maquette validée le 29/11/2026) : rédaction → relecture → correction → relecture…
-- chaque étape par un agent séparé ; publication automatique quand la relecture dit « publiable » ; au plus N tours, sinon « bloqué ».
create table if not exists course_pipelines (
  id          bigserial primary key,
  course_id   integer not null references courses(id) on delete cascade,
  status      text not null check (status in ('redaction', 'relecture', 'correction', 'publie', 'pret', 'bloque', 'arrete')),
  round       integer not null default 1,
  max_rounds  integer not null default 3,
  auto_publish boolean not null default true,
  version_id  uuid references course_versions(id) on delete set null,   -- version en cours d'examen
  review_id   uuid references course_reviews(id) on delete set null,    -- dernière relecture
  claimed_at  timestamptz,                                               -- un agent a pris l'étape en cours
  error       text,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  finished_at timestamptz
);
create unique index if not exists course_pipelines_open on course_pipelines (course_id) where status in ('redaction', 'relecture', 'correction');
create index if not exists course_pipelines_recent on course_pipelines (updated_at desc);

create table if not exists pipeline_steps (
  id          bigserial primary key,
  pipeline_id bigint not null references course_pipelines(id) on delete cascade,
  kind        text not null check (kind in ('redaction', 'relecture', 'correction', 'publication', 'bloque', 'refus')),
  round       integer not null,
  version_id  uuid references course_versions(id) on delete set null,
  review_id   uuid references course_reviews(id) on delete set null,
  detail      text,
  at          timestamptz not null default now()
);
create index if not exists pipeline_steps_p on pipeline_steps (pipeline_id, at);
