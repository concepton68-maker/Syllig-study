-- Thèmes exclus par le propriétaire (RM-CRS-020), complément du 30/11/2026 : trois cours de 6e oubliés par la migration 033.
-- SX116 puberté et reproduction humaine (éducation sexuelle) ; SX112 arbre de parenté et SX113 biodiversité passée (théorie de l'évolution).
update courses set removed_at = coalesce(removed_at, now()), approval = 'ecarte', approval_at = coalesce(approval_at, now()),
       approval_note = coalesce(approval_note, 'Thème exclu par le propriétaire (RM-CRS-020)')
  where code in ('SX112', 'SX113', 'SX116');
update course_pipelines set status = 'arrete', finished_at = now(), updated_at = now(), claimed_at = null
  where status in ('redaction', 'relecture', 'correction', 'verification') and course_id not in (select id from live_courses);
