-- Avis des élèves sur les cours (maquette validée le 07/12/2026, RM-CRS-038 et 039) : une note de compréhension en étoiles (1 à 5)
-- à la fin de la leçon, une seule par élève et par version publiée ; raisons facultatives à 3 étoiles ou moins (liste fermée, pas de texte libre).
create table if not exists course_ratings (
  id          bigserial primary key,
  student_id  uuid not null references students(id) on delete cascade,
  course_id   int  not null references courses(id) on delete cascade,
  version_id  uuid not null references course_versions(id) on delete cascade,
  stars       smallint not null check (stars between 1 and 5),
  reasons     text[] not null default '{}',
  at          timestamptz not null default now(),
  unique (student_id, version_id)
);
create index if not exists course_ratings_version on course_ratings(version_id);
