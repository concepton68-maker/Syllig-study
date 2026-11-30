-- Thèmes exclus par le propriétaire (décision du 30/11/2026, RM-CRS-020) : rien n'est rédigé ni montré aux élèves.
-- Matières entières désactivées (réversible dans Contenu › Programmes) : EMC, arts plastiques et éducation musicale, à tous les niveaux.
update subjects set active = false where name in ('Enseignement moral et civique', 'EMC', 'Arts plastiques', 'Éducation musicale');
-- Cours retirés : éducation sexuelle (SVT 4e), théorie de l'évolution et ce qui s'y rattache (SVT 3e et Seconde, débuts de l'humanité en 6e).
update courses set removed_at = coalesce(removed_at, now())
  where code in ('QG113', 'QG114', 'QG115', 'TG124', 'TG125', 'SX073')
     or (title in ('Biodiversité et évolution', 'Parenté entre les êtres vivants')
         and chapter_id in (select ch.id from chapters ch join subjects s on s.id = ch.subject_id where s.level_code = 'seconde-generale'));
-- circuits ouverts sur ce qui n'est plus visible : arrêtés
update course_pipelines set status = 'arrete', finished_at = now(), updated_at = now(), claimed_at = null
  where status in ('redaction', 'relecture', 'correction') and course_id not in (select id from live_courses);
