-- Mauvais clic au départ d'une évaluation (RM-EVA-016, 07/12/2026) : la copie vide est retirée, l'arrêt est gardé ici
-- (sujet vu, pour donner l'autre sujet au prochain essai ; affiché au parent dans l'Activité).
create table if not exists eval_aborts (
  id          bigserial primary key,
  student_id  uuid not null references students(id) on delete cascade,
  course_id   int  not null references courses(id) on delete cascade,
  variant     int  not null,
  started_at  timestamptz not null,
  aborted_at  timestamptz not null default now(),
  seconds     int  not null
);
create index if not exists eval_aborts_student on eval_aborts(student_id, course_id, aborted_at);
