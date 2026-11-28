-- « Faire refaire » (validé par le propriétaire le 28/11/2026) : le parent demande de refaire une évaluation notée.
-- La copie reste dans l'historique mais ne compte plus (meilleure note, cours acquis) ; l'élève refait une série d'exercices,
-- puis l'évaluation (autre sujet) à partir de redo_after.
alter table eval_attempts add column if not exists redo_at timestamptz;
alter table eval_attempts add column if not exists redo_by uuid references users(id) on delete set null;
alter table eval_attempts add column if not exists redo_note text;
alter table course_progress add column if not exists redo_at timestamptz;
alter table course_progress add column if not exists redo_after timestamptz;
alter table course_progress add column if not exists redo_note text;
