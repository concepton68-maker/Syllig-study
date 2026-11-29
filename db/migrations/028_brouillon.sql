-- Brouillon de l'élève (maquette validée le 29/11/2026) : un par question d'une copie ou d'une série d'exercices ; texte et dessin.
-- Non noté, jamais envoyé à l'IA ; le parent le voit dans « Revoir ensemble ».
create table if not exists scratch_notes (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references students(id) on delete cascade,
  attempt_id    uuid references eval_attempts(id) on delete cascade,
  submission_id uuid references exercise_submissions(id) on delete cascade,
  question_id   text not null,
  text          text not null default '',
  strokes       jsonb not null default '[]'::jsonb,   -- traits : [[x,y,x,y…], …] sur une surface 600 × 400
  updated_at    timestamptz not null default now(),
  check ((attempt_id is null) <> (submission_id is null))
);
create unique index if not exists scratch_attempt_q on scratch_notes (attempt_id, question_id) where attempt_id is not null;
create unique index if not exists scratch_sub_q on scratch_notes (submission_id, question_id) where submission_id is not null;
