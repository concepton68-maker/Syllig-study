-- « Ajouter des schémas » (maquette validée le 06/12/2026, RM-CRS-033) : un circuit court qui n'ajoute que des schémas à la
-- version en ligne. purpose = 'complet' (circuit habituel) | 'schemas' ; note = précision donnée à Claude ;
-- base_version_id = version en ligne au départ (la machine compare chaque dépôt à elle).
alter table course_pipelines add column if not exists purpose text not null default 'complet' check (purpose in ('complet', 'schemas'));
alter table course_pipelines add column if not exists note text;
alter table course_pipelines add column if not exists base_version_id uuid references course_versions(id) on delete set null;
-- étapes du circuit court : demande, schémas déposés, dépôt refusé par la machine (pas seulement des schémas)
alter table pipeline_steps drop constraint if exists pipeline_steps_kind_check;
alter table pipeline_steps add constraint pipeline_steps_kind_check check (kind in ('redaction', 'relecture', 'relecture_croisee', 'controles', 'correction', 'publication', 'bloque', 'refus', 'schemas_demande', 'schemas', 'schemas_refus'));
-- lire_cours n'attribue plus de tâche (06/12/2026) : les tâches verrouillées par une simple lecture sont libérées une fois
update course_pipelines set claimed_at = null where status in ('redaction', 'relecture', 'verification', 'correction') and claimed_at is not null;
