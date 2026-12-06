-- « Faire relire par Claude » avec une précision (maquette validée le 06/12/2026, RM-CRS-034) : la précision est gardée dans
-- course_pipelines.note (colonne de la migration 039) ; étape « demande » du fil (relecture demandée, avec la précision).
alter table pipeline_steps drop constraint if exists pipeline_steps_kind_check;
alter table pipeline_steps add constraint pipeline_steps_kind_check check (kind in ('redaction', 'relecture', 'relecture_croisee', 'controles', 'correction', 'publication', 'bloque', 'refus', 'schemas_demande', 'schemas', 'schemas_refus', 'demande'));
