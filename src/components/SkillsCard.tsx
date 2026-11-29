import { relativeDay, sourcesText, SKILL_MIN_ANSWERS, SKILL_OK_RATE, SKILL_WINDOW_DAYS, type SkillSubject } from '@/lib/skills';

// Compétences mesurées (maquette validée le 29/11/2026) : une ligne par compétence, groupées par matière ; définition exacte
// dans src/lib/skills.ts. Aucun score global.
const LEGEND = `Sur les ${SKILL_WINDOW_DAYS} derniers jours · premier essai, à chaque fois qu’une question corrigée par la plateforme est posée (exercices, révisions, entraînements, petits entraînements, évaluations) : une même question posée plusieurs fois compte à chaque fois ; une réponse compte pour chaque compétence de la question ; une question laissée vide ne compte pas. En évaluation, une question compte juste seulement avec tous ses points. Les points de contrôle de la leçon et les questions rédigées ne comptent pas. Vert « réussie » : au moins ${Math.round(SKILL_OK_RATE * 100)} % de bonnes réponses sur au moins ${SKILL_MIN_ANSWERS} réponses ; orange « à revoir » : moins de ${Math.round(SKILL_OK_RATE * 100)} % sur au moins ${SKILL_MIN_ANSWERS} réponses ; gris : moins de ${SKILL_MIN_ANSWERS} réponses.`;
const TONE = { reussie: { bar: 'var(--color-green, #1B7F4B)', word: `${Math.round(SKILL_OK_RATE * 100)} % ou plus (réussie)` }, a_revoir: { bar: 'var(--color-warm)', word: `moins de ${Math.round(SKILL_OK_RATE * 100)} % (à revoir)` }, peu: { bar: 'var(--color-line-strong)', word: `moins de ${SKILL_MIN_ANSWERS} réponses` } } as const;

export function SkillsCard({ s, now = new Date() }: { s: SkillSubject[]; now?: Date }) {
  return (
    <section className="card flex flex-col gap-3" aria-labelledby="competences" data-skills>
      <h2 id="competences" className="text-lg font-semibold m-0 flex flex-wrap items-baseline gap-x-2">Compétences
        <span className="muted font-normal text-sm">· {SKILL_WINDOW_DAYS} derniers jours · premier essai, à chaque fois qu’une question est posée</span>
        <span className="muted text-sm font-normal" tabIndex={0} data-tip={LEGEND} aria-label={`Définitions : ${LEGEND}`} data-skills-legend>ⓘ</span></h2>
      {s.length === 0 ? <p className="m-0 text-sm muted" data-skills-empty>Pas encore de réponse liée à une compétence sur cette période.</p> : s.map(m => (
        <div key={m.subject} className="flex flex-col" data-skill-subject={m.subject}>
          <h3 className="text-[15px] font-semibold m-0 mb-1">{m.subject}</h3>
          {m.skills.map(r => {
            const t = TONE[r.state];
            return (
              <div key={r.key} tabIndex={0} data-skill={r.id} data-state={r.state} data-tip={`${r.label} · ${t.word} · ${sourcesText(r)} · dernière réponse ${relativeDay(r.last, now)}`}
                className="grid grid-cols-[minmax(0,1fr)_56px_auto] sm:grid-cols-[minmax(0,1fr)_120px_64px_96px] items-center gap-x-3 py-2 border-t border-soft text-sm">
                <span className="truncate">{r.label}</span>
                <span className="h-1.5 rounded-full bg-track overflow-hidden" role="img" aria-label={`${r.ok} bonnes sur ${r.total} (${t.word})`}>
                  <span className="block h-full rounded-full" style={{ background: t.bar, width: `${Math.round((r.ok / r.total) * 100)}%` }} /></span>
                <span className="num text-right whitespace-nowrap" data-skill-count>{r.ok} / {r.total}</span>
                <span className="muted text-right whitespace-nowrap hidden sm:block" data-skill-last>{relativeDay(r.last, now)}</span>
              </div>
            );
          })}
        </div>
      ))}
      <p className="m-0 muted text-xs">Barre : part de bonnes réponses. Pointez une ligne pour voir d’où viennent les réponses.</p>
    </section>
  );
}
