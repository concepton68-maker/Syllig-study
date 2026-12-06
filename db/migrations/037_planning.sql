-- Planning de travail (maquette validée le 06/12/2026, RM-TPS-020) : jours sans séance et vacances posés par le parent.
-- Le planning lui-même est dans students.settings (plan_mode, plan_slots, plan_frame, plan_carry, plan_alert, plan_since).
create table if not exists plan_off (
  id         bigserial primary key,
  student_id uuid not null references students(id) on delete cascade,
  day_from   date not null,
  day_to     date not null check (day_to >= day_from),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists plan_off_student on plan_off(student_id, day_to);
