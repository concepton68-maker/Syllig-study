import { notFound } from 'next/navigation';
import Link from 'next/link';
import { sql } from '@/lib/db';
import { validateCourse, type CourseDocument, type Question } from '@/lib/course-format';
import { PageTitle } from '@/components/Shell';
import { BlockView, SupportTextView, Stars } from '@/components/CourseBlocks';
import { RichText } from '@/components/RichText';
import { publishAction, discardAction, reviewAction, fixAction } from './actions';
import { aiOverview } from '@/lib/ai';
import { VERDICT_LABEL, type Review } from '@/lib/course-review';
import { AutoRefresh } from '@/components/AutoRefresh';
import { Bot } from 'lucide-react';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Screen } from '@/components/Layout';
import { promptContext } from '@/lib/prompt-context';
import { suggestOptions } from '@/lib/prompt-builder';
import { FigureView } from '@/components/Figure';
import { MathText } from '@/components/MathText';
import { shortOptions } from '@/lib/math-text';

type V = { id: string; version: number; status: string; document: CourseDocument; imported_at: Date; source_name: string | null; published_at: Date | null; archived_at: Date | null };

function QuestionAdmin({ q }: { q: Question }) {
  return (
    <div className="border border-line rounded-xl p-4 flex flex-col gap-2">
      <div className="flex flex-wrap gap-2 items-center text-sm">
        <strong>{q.id}</strong><Stars n={q.stars} />
        {q.points !== undefined && <span className="pill bg-soft text-ink-2">{q.points} pt{q.points > 1 ? 's' : ''}</span>}
        <span className="pill bg-soft text-ink-2">{({ open: 'Rédigée', qcm: 'QCM', numeric: 'Numérique', short: 'Réponse courte' })[q.type]}</span>
        {q.lesson_part && <span className="muted">Partie {q.lesson_part}</span>}
        {q.skills?.map(s => <span key={s} className="pill bg-brand-soft text-brand-dark">{s}</span>)}
      </div>
      <p className="m-0 text-[15px]"><RichText text={q.prompt} /></p>
      {q.figure && <FigureView f={q.figure} />}
      {q.options && <ol className={`m-0 pl-6 list-[upper-alpha] text-sm ${shortOptions(q.options) ? 'flex flex-wrap gap-x-10 [&>li]:ml-4' : ''}`}>{q.options.map((o, i) => <li key={i} className={((Array.isArray(q.answer) ? q.answer : [q.answer]) as unknown[]).includes(i) ? 'font-bold text-brand-dark' : ''}><RichText text={o} /></li>)}</ol>}
      {(q.type === 'numeric' || q.type === 'short') && <p className="m-0 text-sm"><strong>Réponse attendue :</strong> <MathText text={Array.isArray(q.answer) ? q.answer.join(' · ') : String(q.answer)} />{q.tolerance ? ` (± ${q.tolerance})` : ''}</p>}
      <div className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-ink"><strong>Corrigé :</strong> <RichText text={q.solution} /></div>
      {q.rubric && <div className="rounded-lg bg-soft px-3 py-2 text-sm"><strong>Barème :</strong> <RichText text={q.rubric} /></div>}
    </div>
  );
}

export default async function CoursePreview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string; importe?: string; onglet?: string; publie?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const courseId = Number(id);
  if (!Number.isInteger(courseId)) notFound();
  const versions = await sql<V[]>`select id, version, status, document, imported_at, source_name, published_at, archived_at from course_versions where course_id = ${courseId} order by version desc`;
  const [lvl] = await sql<{ name: string }[]>`select l.name from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id join levels l on l.code = s.level_code where c.id = ${courseId}`;
  if (!versions.length) notFound();
  const tab = ['lecon', 'exercices', 'evaluation'].includes(sp.onglet ?? '') ? sp.onglet! : 'lecon';
  const v = versions.find(x => x.id === sp.v) ?? versions.find(x => x.status === 'draft') ?? versions.find(x => x.status === 'published') ?? versions[0];
  const doc = v.document;
  const check = validateCourse(doc);
  const warnings = check.warnings;
  // paramètres portés par le fichier du cours (ce sont eux que la plateforme applique), comparés aux réglages proposés
  const ctx = await promptContext(courseId);
  const want = ctx ? suggestOptions(ctx).options : null;
  // alerte seulement quand c'est pertinent pour l'élève (chrono, nouvelle tentative, note sur 20, entraînement suffisant)
  const facts = [
    { label: 'Évaluation : temps imparti', value: `${doc.evaluation.duration_min} min`, expected: want ? `${want.evalMinutes} min` : null, off: !!want && Math.abs(doc.evaluation.duration_min - want.evalMinutes) > 5,
      why: 'c’est le chrono de l’élève' },
    { label: 'Sujets d’évaluation', value: String(doc.evaluation.variants.length), expected: '2', off: doc.evaluation.variants.length < 2, why: 'une nouvelle tentative reprendrait le même sujet' },
    { label: 'Barème', value: `${doc.evaluation.total_points} points`, expected: '20 points', off: doc.evaluation.total_points !== 20, why: 'la note ne serait pas sur 20' },
    { label: 'Exercices', value: String(doc.exercises.items.length), expected: want ? `≈ ${want.exercises}` : null, off: doc.exercises.items.length < 5, why: 'trop peu d’entraînement avant l’évaluation' },
    { label: 'Leçon', value: `${doc.lesson.duration_min} min · ${doc.lesson.parts.length} parties`, expected: want ? `${want.lessonMinutes} min` : null,
      off: !!want && (doc.lesson.duration_min > want.lessonMinutes * 2 || doc.lesson.duration_min < want.lessonMinutes / 2), why: 'durée très éloignée de celle prévue' },
  ];
  const offCount = facts.filter(p => p.off).length;
  // relecture par l'IA : dernière relecture du cours, tâches en cours
  const reviewReady = (await aiOverview()).ready.relecture;
  const [review] = await sql<{ id: string; created_at: Date; version: number; provider: string; model: string; data: Review; fixed: number | null }[]>`
    select r.id, r.created_at, v.version, r.provider, r.model, r.data, (select version from course_versions f where f.id = r.fixed_version_id) as fixed
    from course_reviews r join course_versions v on v.id = r.version_id where r.course_id = ${courseId} order by r.created_at desc limit 1`;
  const [job] = await sql<{ kind: string; status: string; progress: string | null; error: string | null }[]>`
    select kind, status, progress, error from jobs where kind in ('relecture', 'cours_corrige')
      and (payload->>'courseId' = ${String(courseId)} or payload->>'reviewId' in (select id::text from course_reviews where course_id = ${courseId}))
    order by id desc limit 1`;
  const running = !!job && (job.status === 'en_attente' || job.status === 'en_cours');

  return (
    <Screen top={<>
      <PageTitle kicker={`${lvl?.name ?? doc.level} · ${doc.subject} · ${doc.code}`} title={doc.title}
        sub={`Version ${v.version} · ${({ draft: 'brouillon', published: 'publiée', archived: 'archivée' } as Record<string, string>)[v.status]} · arrivée le ${v.imported_at.toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}${v.source_name ? ` depuis ${v.source_name}` : ''}${v.published_at ? ` · mise en ligne le ${v.published_at.toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}` : ''}${v.archived_at ? ` · retirée le ${v.archived_at.toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}` : ''}`}>
        <Link className="btn" href={v.status === 'draft' ? '/contenu/a-relire' : '/contenu'}>‹ {v.status === 'draft' ? 'À relire' : 'Catalogue'}</Link>
        {v.status === 'draft' && (
          <form action={discardAction}>
            <input type="hidden" name="version" value={v.id} />
            <ConfirmButton className="btn btn-danger" danger confirmLabel="Écarter le brouillon" message="Écarter ce brouillon ? Il ne sera jamais visible des élèves.">Écarter le brouillon</ConfirmButton>
          </form>
        )}
        <Link className="btn" href={`/contenu/generer/${courseId}`}>Nouvelle consigne</Link>
        {v.status === 'draft' && (
          <form action={publishAction}>
            <input type="hidden" name="version" value={v.id} /><input type="hidden" name="course" value={courseId} />
            <ConfirmButton className="btn btn-primary" message="Publier cette version ? Les élèves la verront aussitôt.">Publier cette version</ConfirmButton>
          </form>
        )}
      </PageTitle>
    </>}>

      {sp.publie && <p role="status" className="rounded-xl bg-brand-soft text-brand-ink px-4 py-3 m-0 text-sm"><strong>Publié.</strong> Cette version est maintenant celle que voient les élèves.</p>}
      {sp.importe && <p role="status" className="rounded-xl bg-brand-soft text-brand-ink px-4 py-3 m-0 text-sm"><strong>Import réussi.</strong> Relisez le cours ci-dessous (vue complète avec corrigés), puis publiez-le.</p>}
      <section className="card !py-3 flex flex-col gap-2" aria-labelledby="parametres">
        <h2 id="parametres" className="text-base font-semibold m-0">Paramètres du cours <span className="muted font-normal text-sm">— ceux du fichier, appliqués aux élèves (dont le temps imparti de l’évaluation)</span></h2>
        <div className="grid gap-2 grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
          {facts.map(p => (
            <span key={p.label} className={`rounded-xl px-3 py-2 text-sm ${p.off ? 'bg-warm-soft text-warm-dark' : 'bg-surface-2 border border-line'}`}>
              <span className="block text-xs font-semibold uppercase tracking-wide opacity-80">{p.label}</span>
              <strong className="num">{p.value}</strong>{p.expected && <span className="block text-xs">{p.off ? `⚠ demandé : ${p.expected} — ${p.why}` : `demandé : ${p.expected}`}</span>}
            </span>
          ))}
        </div>
        {offCount > 0 && <p className="m-0 text-sm text-warm-dark">{offCount} point{offCount > 1 ? 's' : ''} à vérifier avant de publier (si ce n’est pas voulu : « Nouvelle consigne » et redemandez à Claude).</p>}
      </section>

      <section className="card !py-3 flex flex-col gap-3" aria-labelledby="relecture">
        <AutoRefresh active={running} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="relecture" className="text-base font-semibold m-0 flex items-center gap-2"><Bot size={18} aria-hidden="true" />Relecture par Claude</h2>
          {running ? <span className="pill bg-accent-soft text-ink-2">{job!.kind === 'relecture' ? 'Relecture' : 'Correction'} en cours{job!.progress ? ` · ${job!.progress}` : '…'}</span>
            : reviewReady ? <form action={reviewAction.bind(null, courseId)}><button className="btn" type="submit">{review ? 'Relire à nouveau' : 'Faire relire par Claude'}</button></form>
            : <span className="muted text-sm">Choisissez une IA pour « Relecture et correction des cours » (Contenu › IA).</span>}
        </div>
        {job?.status === 'echec' && <p role="alert" className="m-0 rounded-lg bg-warm-soft text-warm-dark px-3 py-2 text-sm">La dernière {job.kind === 'relecture' ? 'relecture' : 'correction'} a échoué : {job.error}</p>}
        {!review ? <p className="m-0 muted text-sm">Claude relit le cours comme un inspecteur : erreurs de fond, corrigés faux, barèmes, adéquation au niveau. Elle liste les problèmes ; vous décidez ensuite de les faire corriger.</p> : (
          <div className="flex flex-col gap-2 text-sm">
            <p className="m-0"><span className={`pill ${review.data.verdict === 'publiable' ? 'bg-brand-soft text-brand-dark' : 'bg-warm-soft text-warm-dark'}`}>{VERDICT_LABEL[review.data.verdict]}</span>
              <span className="muted"> · relecture de la v{review.version} · {review.created_at.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {review.provider} ({review.model})</span></p>
            <p className="m-0">{review.data.synthese}</p>
            {(['bloquant', 'important', 'mineur'] as const).map(g => {
              const list = review.data.problemes.filter(p => p.gravite === g);
              return list.length > 0 && (
                <div key={g} className="flex flex-col gap-1">
                  <strong className={g === 'mineur' ? 'muted' : 'text-warm-dark'}>{g === 'bloquant' ? 'Bloquant' : g === 'important' ? 'Important' : 'Mineur'} ({list.length})</strong>
                  <ul className="m-0 pl-5 list-disc flex flex-col gap-1">{list.map((p, i) => <li key={i}><strong>{p.ou}</strong> — {p.constat} <span className="muted">→ {p.correction}</span></li>)}</ul>
                </div>
              );
            })}
            {review.data.problemes.length === 0 && <p className="m-0 text-brand-dark font-semibold">Aucun problème relevé.</p>}
            {review.fixed ? <p className="m-0">Version corrigée : <Link href={`/contenu/cours/${courseId}`} className="font-semibold">v{review.fixed}, en brouillon à relire</Link>.</p>
              : review.data.problemes.length > 0 && !running && reviewReady && (
                <form action={fixAction.bind(null, review.id)}><ConfirmButton className="btn btn-primary" confirmLabel="Faire corriger"
                  message={`Faire corriger ces ${review.data.problemes.length} problème(s) par Claude ? Le cours repasse dans le circuit : correction, deux relectures, puis publication si tout est vert.`}>Faire corriger par Claude</ConfirmButton></form>)}
          </div>
        )}
      </section>

      {warnings.length > 0 && (
        <div className="rounded-xl bg-soft px-4 py-3"><strong className="text-sm">Remarques du contrôle automatique</strong>
          <ul className="text-sm mt-2 mb-0 pl-5 list-disc">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>
      )}

      <div className="flex flex-wrap gap-2 text-sm">
        {versions.map(x => <Link key={x.id} href={`?v=${x.id}&onglet=${tab}`} className={`pill ${x.id === v.id ? 'bg-brand text-white' : 'bg-white border border-line text-ink-2'}`}>v{x.version} · {({ draft: 'brouillon', published: 'publiée', archived: 'archivée' } as Record<string, string>)[x.status]}</Link>)}
      </div>

      <nav aria-label="Parties du cours" className="flex flex-wrap gap-2 border-b border-line pb-3">
        {[['lecon', '① Leçon'], ['exercices', '② Exercices'], ['evaluation', '③ Évaluation et corrigés']].map(([id, label]) => (
          <Link key={id} href={`?v=${v.id}&onglet=${id}`} aria-current={tab === id ? 'page' : undefined}
            className={`navlink border ${tab === id ? 'bg-brand text-white border-brand hover:bg-brand-dark hover:text-white' : 'border-line'}`}>{label}</Link>
        ))}
      </nav>

      {tab === 'lecon' && <section className="card flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">① Leçon · {doc.lesson.duration_min} min</h2>
        {doc.lesson.objectives.length > 0 && <ul className="m-0 pl-6 list-disc">{doc.lesson.objectives.map((o, i) => <li key={i}><RichText text={o} /></li>)}</ul>}
        {doc.lesson.essential && <BlockView block={{ type: 'callout', kind: 'essentiel', text: doc.lesson.essential }} />}
        {doc.lesson.parts.map((p, i) => (
          <div key={i} className="flex flex-col gap-3 border-t border-line pt-4">
            <h3 className="text-xl font-semibold">Partie {i + 1} · {p.title}</h3>
            {p.blocks.map((b, j) => <BlockView key={j} block={b} />)}
            {p.autrement?.length ? (
              <div className="rounded-xl border-2 border-[#1B6E45]/40 p-4 flex flex-col gap-3" data-alt-admin>
                <span className="lbl">Explique-moi autrement · seconde explication</span>
                {p.autrement.map((b, j) => <BlockView key={j} block={b} />)}
              </div>
            ) : null}
            {p.checkpoint && (
              <div className="rounded-xl border-2 border-brand p-4 flex flex-col gap-3">
                <span className="lbl">Point de contrôle · {p.checkpoint.variants.length} variantes</span>
                {p.checkpoint.variants.map((cv, k) => (
                  <div key={k} className="text-sm">
                    <strong>{k + 1}. <RichText text={cv.prompt} /></strong>{cv.quote && <em className="block muted">« <RichText text={cv.quote} /> »</em>}
                    <ol className={`m-0 pl-6 list-[upper-alpha] ${shortOptions(cv.options) ? 'flex flex-wrap gap-x-10 [&>li]:ml-4' : ''}`}>{cv.options.map((o, l) => <li key={l} className={l === cv.answer ? 'font-bold text-brand-dark' : ''}><RichText text={o} /></li>)}</ol>
                    {cv.hint && <span className="muted">Indice : {cv.hint}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {doc.lesson.memo && (
          <div className="border-t border-line pt-4"><h3 className="text-xl font-semibold mb-2">Fiche mémo</h3>
            <table className="tbl"><tbody>{doc.lesson.memo.map((m, i) => <tr key={i}><td className="font-semibold w-48">{m.label}</td><td><RichText text={m.text} /></td></tr>)}</tbody></table></div>
        )}
      </section>}

      {tab === 'exercices' && <section className="card flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">② Exercices · {doc.exercises.duration_min} min · seuil {doc.exercises.pass_threshold}/10</h2>
        {doc.exercises.instructions && <p className="m-0">{doc.exercises.instructions}</p>}
        {doc.exercises.texts.map(t => <SupportTextView key={t.id} t={t} />)}
        {doc.exercises.items.map(q => <QuestionAdmin key={q.id} q={q} />)}
      </section>}

      {tab === 'evaluation' && <section className="card flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">③ Évaluation · {doc.evaluation.duration_min} min · /{doc.evaluation.total_points} · {doc.evaluation.variants.length} sujet{doc.evaluation.variants.length > 1 ? 's' : ''}</h2>
        {doc.evaluation.conditions && <p className="m-0">{doc.evaluation.conditions}</p>}
        {doc.evaluation.variants.map((ev, vi) => (
          <div key={vi} className="flex flex-col gap-3 border-t border-line pt-4">
            <h3 className="text-xl font-semibold">Sujet {vi + 1}</h3>
            {ev.texts.map(t => <SupportTextView key={t.id} t={t} />)}
            {ev.sections.map((s, si) => (
              <div key={si} className="flex flex-col gap-3"><div className="lbl">{s.label}</div>{s.questions.map(q => <QuestionAdmin key={q.id} q={q} />)}</div>
            ))}
          </div>
        ))}
      </section>}
    </Screen>
  );
}
