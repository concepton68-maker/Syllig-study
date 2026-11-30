// Bilan : chaque révision espacée, par cours, et la prochaine date (maquette validée le 26/11/2026). Faits seulement.
type Row = { course_id: number; title: string; subject: string; due_at: Date; results: { at: Date; ok: number; total: number; gap_days: number; passed: boolean }[] };
const LEGEND = 'Depuis le 1er septembre. J+n : révision faite n jours après la précédente (ou après la fin de la leçon, même ancienne : les leçons finies avant la mise en place des révisions sont rattrapées à 2 par jour). 4/5 : questions justes, corrigées par la plateforme. Orange : moins de 80 % de bonnes réponses.';
const fr = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short' });
const daysTo = (d: Date) => {
  const p = (x: Date) => new Date(x.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })).getTime();
  return Math.round((p(d) - p(new Date())) / 864e5);
};

export function RevisionsCard({ r }: { r: { courses: Row[]; ok: number; total: number; count: number } }) {
  return (
    <section className="card flex flex-col gap-3" aria-labelledby="revisions" data-revisions>
      <div className="flex flex-wrap justify-between items-baseline gap-2">
        <h2 id="revisions" className="text-lg font-semibold m-0">Révisions <span className="muted text-sm font-normal" tabIndex={0} data-tip={LEGEND} data-tip-pos="bottom" aria-label={`Définitions : ${LEGEND}`}>ⓘ</span></h2>
        {r.count > 0 && <span className="text-sm" data-revisions-total tabIndex={0} data-tip="depuis le 1er septembre" data-tip-pos="bottom"><strong>{r.ok} questions justes sur {r.total}</strong> <span className="muted">· {r.count} révision{r.count > 1 ? 's' : ''}</span></span>}
      </div>
      {r.courses.length === 0 ? <p className="m-0 text-sm muted">La première révision est programmée le lendemain des exercices remis.</p> : (
        <div className="flex flex-col">
          <div className="hidden sm:grid grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)_110px] gap-3 py-1.5 text-[11.5px] font-semibold uppercase tracking-wide muted border-b border-line"><span>Cours</span><span>Chaque révision</span><span className="text-right">Prochaine</span></div>
          {r.courses.map(c => {
            const d = daysTo(c.due_at);
            const pill = (x: Row['results'][number], i: number) => <span key={i} data-tip={`le ${fr(x.at)}`} tabIndex={0} className={`pill !py-0.5 text-[12.5px] font-semibold whitespace-nowrap ${x.passed ? 'bg-brand-soft text-brand-dark' : 'bg-warm-soft text-warm-dark'}`}>J+{x.gap_days} · {x.ok}/{x.total}</span>;
            const last = c.results.at(-1);
            return (
              <div key={c.course_id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] sm:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)_110px] gap-x-3 py-2 border-b border-soft items-center text-sm" data-revision-course={c.course_id}>
                <span className="min-w-0" tabIndex={0} data-tip={`${c.title} · ${c.subject}`}><strong className="block truncate">{c.title}</strong></span>
                <span className="hidden sm:flex flex-wrap gap-1">{c.results.length === 0 ? <span className="text-[13px] muted">—</span> : c.results.map(pill)}</span>
                <span className="sm:hidden" tabIndex={0} data-tip={c.results.length ? c.results.map(x => `J+${x.gap_days} · ${x.ok}/${x.total} (le ${fr(x.at)})`).join(' ; ') : 'pas encore de révision'}>{last ? <span className={`pill !py-0.5 text-[12.5px] font-semibold ${last.passed ? 'bg-brand-soft text-brand-dark' : 'bg-warm-soft text-warm-dark'}`}>{c.results.length > 1 ? `${c.results.length} · ` : ''}{last.ok}/{last.total}</span> : <span className="muted">—</span>}</span>
                <span className="text-right whitespace-nowrap" tabIndex={0} data-tip={`prochaine révision le ${fr(c.due_at)}`}>{d < 0 ? 'pas encore faite' : d === 0 ? 'aujourd’hui' : d === 1 ? 'demain' : `dans ${d} jours`}</span>
              </div>
            );
          })}
        </div>
      )}
      <details className="border-t border-line pt-3" data-revisions-sources>
        <summary className="cursor-pointer font-semibold text-sm">Comment c’est calculé, et sur quelles études</summary>
        <div className="flex flex-col gap-3 pt-2.5 text-sm leading-relaxed">
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
            <div className="rounded-xl bg-surface-2 px-3.5 py-3"><strong>La règle</strong><br />Leçon finie → révision le lendemain. Puis 3, 7, 14, 30 et 60 jours si au moins 80 % de bonnes réponses (4 sur 5). Sinon → on revient à 1 jour. Au plus 2 cours par jour.</div>
            <div className="rounded-xl bg-surface-2 px-3.5 py-3"><strong>Les questions</strong><br />Jusqu’à 5 par cours, corrigées par la plateforme, prises dans les exercices et les points de contrôle du cours (jamais dans l’évaluation), celles revues le moins récemment ; pas deux fois de suite la même quand le cours en a assez.</div>
          </div>
          <ul className="m-0 pl-5 flex flex-col gap-1.5">
            <li><strong>Se tester fait mieux retenir que relire</strong>, mesuré à plusieurs jours : Roediger &amp; Karpicke (2006), <em>Psychological Science</em> ; méta-analyse Adesope, Trevisan &amp; Sundararajan (2017), <em>Review of Educational Research</em>.</li>
            <li><strong>Espacer fait mieux retenir que tout faire d’un coup</strong> : méta-analyse Cepeda et al. (2006), <em>Psychological Bulletin</em> ; revue Kang (2016), <em>Policy Insights from the Behavioral and Brain Sciences</em>.</li>
            <li><strong>Les deux seules techniques notées « utilité élevée » sur dix étudiées</strong> : Dunlosky et al. (2013), <em>Psychological Science in the Public Interest</em>.</li>
          </ul>
          <span className="text-[13px] muted">Ce qui n’est pas prouvé, donc choisi par convention : les intervalles qui s’allongent (méthode des boîtes de Leitner, 1972) n’ont pas d’avantage établi sur des intervalles égaux : les résultats publiés sont partagés (par ex. Karpicke &amp; Roediger, 2007 ; Storm, Bjork &amp; Storm, 2010) ; l’intervalle idéal dépend de la date à laquelle on veut retenir (Cepeda et al., 2008) ; le retour à 1 jour après un échec est une convention.</span>
        </div>
      </details>
    </section>
  );
}
