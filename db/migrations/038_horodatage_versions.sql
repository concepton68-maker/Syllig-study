-- Versions des cours horodatées (06/12/2026, RM-CRS-031) : arrivée (imported_at), dernière mise en ligne (published_at), retrait (archived_at).
-- Les retraits passés ne sont pas connus : laissés vides (on n'invente pas de date).
alter table course_versions add column if not exists archived_at timestamptz;
