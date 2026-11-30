-- Qualité des cours (décision du propriétaire, 30/11/2026 ; maquette validée) : feu vert d'abord, puis contrôles automatiques
-- prouvés (calculs refaits par la machine, cohérence, deux relectures indépendantes), surveillance après publication.

-- 0. Feu vert du propriétaire (RM-CRS-021) : retenu, écarté ou à décider, sur la matière, le chapitre et le cours.
-- État effectif d'un cours : le sien s'il est décidé, sinon celui de son chapitre, sinon celui de sa matière.
alter table subjects add column if not exists approval text not null default 'a_decider' check (approval in ('retenu', 'ecarte', 'a_decider'));
alter table chapters add column if not exists approval text not null default 'a_decider' check (approval in ('retenu', 'ecarte', 'a_decider'));
alter table courses add column if not exists approval text not null default 'a_decider' check (approval in ('retenu', 'ecarte', 'a_decider'));
alter table courses add column if not exists approval_note text;            -- raison d'un retrait (Qualité › Retirer)
alter table courses add column if not exists approval_at timestamptz;
-- état initial : déjà publié → retenu ; retiré → écarté ; matière désactivée (choix du propriétaire, migration 033) → écartée
-- (ses cours en héritent : ils redeviennent « à décider » si la matière est un jour retenue) ; le reste → à décider
update courses c set approval = 'retenu', approval_at = now()
  where exists (select 1 from course_versions v where v.course_id = c.id and v.status = 'published');
update subjects set approval = 'ecarte' where not active or removed_at is not null;
update courses c set approval = 'a_decider' where approval = 'retenu'
  and chapter_id in (select ch.id from chapters ch join subjects s on s.id = ch.subject_id where not s.active or s.removed_at is not null);
update courses set approval = 'ecarte', approval_at = now() where removed_at is not null;

create or replace view course_approval as
  select c.id, case when c.approval <> 'a_decider' then c.approval when ch.approval <> 'a_decider' then ch.approval else s.approval end as approval
  from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id;

-- cours visibles des élèves : rien de désactivé, de supprimé ni d'écarté au-dessus d'eux
create or replace view live_courses as
  select c.id from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id join levels l on l.code = s.level_code
  where c.removed_at is null and ch.active and ch.removed_at is null and s.active and s.removed_at is null and l.active and l.removed_at is null
    and (case when c.approval <> 'a_decider' then c.approval when ch.approval <> 'a_decider' then ch.approval else s.approval end) <> 'ecarte';

-- 1–3. Preuves des contrôles, une ligne par contrôle et par version (RM-CRS-022 à RM-CRS-024)
create table if not exists course_checks (
  id          bigserial primary key,
  course_id   integer not null references courses(id) on delete cascade,
  version_id  uuid not null references course_versions(id) on delete cascade,
  kind        text not null check (kind in ('calculs', 'coherence', 'relecture_croisee')),
  ok          boolean,                     -- null : sans objet (calculs) ou non faite (seconde relecture)
  detail      jsonb not null default '{}'::jsonb,
  at          timestamptz not null default now()
);
create index if not exists course_checks_version on course_checks (version_id, kind, at desc);
create index if not exists course_checks_course on course_checks (course_id, at desc);

-- seconde relecture (serveur) : une file à part, jamais prise par le connecteur
alter table jobs drop constraint if exists jobs_kind_check;
alter table jobs add constraint jobs_kind_check check (kind in ('correction', 'bilan', 'cours', 'relecture', 'cours_corrige', 'relecture_croisee'));
alter table course_reviews add column if not exists kind text not null default 'relecture' check (kind in ('relecture', 'croisee'));

-- circuit : étape « vérification » (relecture de Claude faite, seconde relecture ou contrôles attendus)
alter table course_pipelines drop constraint if exists course_pipelines_status_check;
alter table course_pipelines add constraint course_pipelines_status_check check (status in ('redaction', 'relecture', 'verification', 'correction', 'publie', 'pret', 'bloque', 'arrete'));
drop index if exists course_pipelines_open;
create unique index if not exists course_pipelines_open on course_pipelines (course_id) where status in ('redaction', 'relecture', 'verification', 'correction');
alter table course_pipelines add column if not exists review_started_at timestamptz;   -- entrée en relecture de la version examinée
alter table pipeline_steps drop constraint if exists pipeline_steps_kind_check;
alter table pipeline_steps add constraint pipeline_steps_kind_check check (kind in ('redaction', 'relecture', 'relecture_croisee', 'controles', 'correction', 'publication', 'bloque', 'refus'));

-- 6. Signalements après publication (RM-CRS-026, RM-DON-015) : la question et la raison, jamais envoyées avec un nom
create table if not exists course_reports (
  id          bigserial primary key,
  course_id   integer not null references courses(id) on delete cascade,
  version_id  uuid references course_versions(id) on delete set null,
  place       text not null check (place in ('exercices', 'evaluation', 'revision')),
  question_id text not null,
  reason      text not null check (reason in ('corrige_faux', 'enonce_ambigu', 'faute', 'autre')),
  note        text check (char_length(note) <= 300),
  user_id     uuid,
  student_id  uuid,
  role        text not null,
  status      text not null default 'ouvert' check (status in ('ouvert', 'traite')),
  created_at  timestamptz not null default now(),
  handled_at  timestamptz
);
create index if not exists course_reports_course on course_reports (course_id, status);
