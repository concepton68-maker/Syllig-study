-- Décision du propriétaire (06/12/2026) : tout ce qui touche aux cours (rédaction, relecture, seconde relecture, correction,
-- programme) est fait par Claude, par le connecteur ; Mistral reste seulement pour les données d'élèves (correction, bilan).
-- Les secondes relectures encore en file pour le serveur sont closes : un second agent Claude les fera dans le circuit.
update jobs set status = 'echec', finished_at = now(), progress = null,
  error = 'Seconde relecture confiée à un second agent Claude (décision du propriétaire, 06/12/2026)'
where kind = 'relecture_croisee' and status in ('en_attente', 'en_cours');
-- les commandes de rédaction ou de relecture encore en file pour le serveur passent au circuit Claude (reprises par adoptAll)
