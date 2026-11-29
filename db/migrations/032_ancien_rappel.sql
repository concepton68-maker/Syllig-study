-- Ancien rappel de révision selon la note (remplacé le 26/11/2026 par les révisions espacées) : dates périmées effacées
update course_progress set next_review_at = null where next_review_at is not null;
