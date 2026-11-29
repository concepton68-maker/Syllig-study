-- Apprentissage ciblé (maquette validée par le propriétaire le 29/11/2026) : questions « à revoir », petit entraînement.
-- Règles : referentiel/apprentissage-cible.json ; code : src/lib/review-targets.ts, src/lib/practice.ts, src/lib/revisions.ts.

-- Une question de la banque d'un cours (exercices et points de contrôle corrigés par la plateforme) ratée au premier essai,
-- ou liée par une compétence à une question d'évaluation qui n'a pas eu tous ses points. Une seule ligne ouverte par question.
create table if not exists review_targets (
  id            bigserial primary key,
  student_id    uuid not null references students(id) on delete cascade,
  course_id     int  not null references courses(id) on delete cascade,
  item_key      text not null,                       -- question de la banque : ex:<id> ou cp:<partie>:<variante>
  skill_id      text,                                -- compétence de la question (ou partagée avec la question d'évaluation ratée)
  source        text not null check (source in ('point_controle', 'exercices', 'revision', 'entrainement', 'rattrapage', 'evaluation')),
  source_ref    text not null,                       -- dernière erreur : série d'exercices, séance, copie (id), partie de leçon
  step          int  not null default 0,             -- bonnes réponses cumulées (0, 1, 2) : prochain passage à 1, 3 puis 7 jours
  streak        int  not null default 0,             -- bonnes réponses de suite ; 2 → plus « à revoir »
  due_at        timestamptz not null,
  created_at    timestamptz not null default now(),
  last_error_at timestamptz not null default now(),
  resolved_at   timestamptz
);
create unique index if not exists review_targets_open on review_targets(student_id, course_id, item_key) where resolved_at is null;
create index if not exists review_targets_due on review_targets(student_id, due_at) where resolved_at is null;
create index if not exists review_targets_source on review_targets(source, source_ref) where resolved_at is null;

-- Petit entraînement (« rattrapage ») : une compétence d'un cours, sans note, sans toucher au calendrier des révisions espacées
alter table review_sessions add column if not exists skill_id text;
alter table review_sessions drop constraint if exists review_sessions_kind_check;
alter table review_sessions add constraint review_sessions_kind_check check (kind in ('revision', 'entrainement', 'rattrapage')
  and (kind = 'revision' or course_id is not null) and (kind <> 'rattrapage' or skill_id is not null));
create index if not exists review_sessions_practice on review_sessions(student_id, course_id, skill_id) where kind = 'rattrapage';

-- « Plus tard » sur la carte du petit entraînement : cachée pour cette compétence jusqu'au lendemain
create table if not exists practice_later (
  student_id uuid not null references students(id) on delete cascade,
  course_id  int  not null references courses(id) on delete cascade,
  skill_id   text not null,
  until      timestamptz not null,
  primary key (student_id, course_id, skill_id)
);
