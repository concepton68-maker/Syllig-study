-- Pause demandée par l'élève (validé par le propriétaire le 29/11/2026) : bouton « Pause » en leçon, exercices, révision ou évaluation,
-- avec une raison ; le temps ne compte pas ; en évaluation, le chrono s'arrête (si le parent l'autorise : settings.eval_pause).
create table if not exists student_pauses (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references students(id) on delete cascade,
  session_id     uuid references work_sessions(id) on delete set null,
  attempt_id     uuid references eval_attempts(id) on delete cascade,
  kind           text not null,
  course_id      int references courses(id) on delete set null,
  reason         text not null check (reason in ('repas', 'besoin', 'appel', 'toilettes', 'autre')),
  note           text,
  started_at     timestamptz not null default now(),
  last_seen      timestamptz not null default now(),
  ended_at       timestamptz,
  eval_remaining int            -- secondes restantes du chrono au moment de la pause (évaluation)
);
create index if not exists student_pauses_student on student_pauses (student_id, started_at desc);
-- signal envoyé pendant une pause demandée (affiché comme « pause demandée » dans le graphe des temps, jamais compté)
alter table activity_beats add column if not exists paused boolean not null default false;
-- temps passé en pause pendant une évaluation : déduit du temps « rendue en … sur … »
alter table eval_attempts add column if not exists paused_seconds int not null default 0;
