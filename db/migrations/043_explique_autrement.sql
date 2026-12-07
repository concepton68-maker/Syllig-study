-- « Explique-moi autrement » (maquette validée le 07/12/2026, RM-CRS-041 et 042) :
-- ouvertures de la seconde explication d'une partie de leçon (élève, version, partie ; bouton ou proposée après deux erreurs),
-- et circuit court « autrement » (ajout des secondes explications à un cours en ligne, sur le modèle des schémas).
create table if not exists lesson_alt_views (
  id bigserial primary key,
  student_id uuid not null references students(id) on delete cascade,
  course_id int not null references courses(id) on delete cascade,
  version_id uuid not null references course_versions(id) on delete cascade,
  part_index smallint not null check (part_index >= 0),
  trigger text not null check (trigger in ('bouton', 'erreurs')),
  at timestamptz not null default now());
create index if not exists lesson_alt_views_version on lesson_alt_views(version_id, part_index);
create index if not exists lesson_alt_views_student on lesson_alt_views(student_id, at);
alter table course_pipelines drop constraint if exists course_pipelines_purpose_check;
alter table course_pipelines add constraint course_pipelines_purpose_check check (purpose in ('complet', 'schemas', 'autrement'));
alter table pipeline_steps drop constraint if exists pipeline_steps_kind_check;
alter table pipeline_steps add constraint pipeline_steps_kind_check check (kind in ('redaction', 'relecture', 'relecture_croisee', 'controles', 'correction', 'publication', 'bloque', 'refus', 'schemas_demande', 'schemas', 'schemas_refus', 'demande', 'autrement_demande', 'autrement', 'autrement_refus'));
