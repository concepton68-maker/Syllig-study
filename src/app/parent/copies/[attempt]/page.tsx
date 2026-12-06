import Link from 'next/link';
import { GradeForm } from './GradeForm';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { assertParentOf } from '@/lib/access';
import { getAttempt, evalTimes } from '@/lib/evaluation';
import { versionById } from '@/lib/progress';
import { evalQuestions } from '@/lib/course-format';
import { RichText } from '@/components/RichText';
import { SupportTextView } from '@/components/CourseBlocks';
import { validateGrade, requestRedoAction, cancelRedoAction } from '../actions';
import { redoState } from '@/lib/redo';
import { pausesOf, PAUSE_REASONS } from '@/lib/pauses';
import { Screen } from '@/components/Layout';
import { duree } from '@/lib/duration';
import { FigureView } from '@/components/Figure';
import { MathText } from '@/components/MathText';
import { scratchOf } from '@/lib/scratch';
import { ScratchView } from '@/components/Scratchpad';
import { Info } from '@/components/Info';

export const dynamic = 'force-dynamic';

export default async function CopyReview({ params, searchParams }: { params: Promise<{ attempt: string }>; searchParams: Promise<{ erreur?: string; refaire?: string }> }) {
  const { attempt } = await params;
  const { erreur, refaire } = await searchParams;
  const u = await requireUser('parent');
  if (!z.string().uuid().safeParse(attempt).success) notFound();
  const a = await getAttempt(attempt);
  if (!a || !(['submitted', 'graded'].includes(a.status) || (a.status === 'cancelled' && a.redo_at))) notFound();
  const student = await assertParentOf(u.id, a.student_id);
  const doc = (await versionById(a.version_id))!.document;
  const [c] = await sql<{ title: string }[]>`select title from courses where id = ${a.course_id}`;
  const variant = doc.evaluation.variants[a.variant % doc.evaluation.variants.length];
  const qs = evalQuestions(doc, a.variant);
  const graded = a.status === 'graded';
  const val = (id: string) => graded ? a.scores?.[id] : a.proposal?.[id]?.points;
  const com = (id: string) => graded ? a.feedback?.[id] : a.proposal?.[id]?.comment;
  const sentBack = a.status === 'cancelled';
  const scr = await scratchOf('eval', a.id);
  const redo = graded || a.status === 'submitted' || sentBack ? await redoState(a.id) : null;
  const pauses = await pausesOf(a.student_id, { attemptId: a.id });
  const t = (d: Date) => d.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
  const day = (d: Date) => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
  const tm = evalTimes(a, doc.evaluation.duration_min);

  return (
    <Screen top={
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="lbl">{student.first_name} · tentative {a.attempt_no}</span>
          <h1 className="text-[28px] font-bold">{c.title}</h1>
          <span className="muted text-sm">{tm.used !== null ? (tm.atEnd ? `Rendue à la fin du temps (${duree(tm.allowed)})` : `Remise en ${duree(tm.used)} sur ${duree(tm.allowed)}`) : ''}{a.focus_losses ? ` · page quittée ${a.focus_losses} fois (${a.focus_lost_seconds < 60 ? 'moins d’1 min' : duree(Math.floor(a.focus_lost_seconds / 60))} au total)` : ' · page jamais quittée'}{a.paste_blocked ? ` · ${a.paste_blocked} collage(s) bloqué(s)` : ''}</span>
          {pauses.length > 0 && <span className="text-sm" data-copy-pauses>{pauses.length} pause{pauses.length > 1 ? 's' : ''} demandée{pauses.length > 1 ? 's' : ''}, chrono arrêté : {pauses.map(p => `${t(p.started_at)}–${t(p.ended_at ?? p.started_at)} (${duree(Math.max(0, Math.floor(((p.ended_at ?? p.started_at).getTime() - p.started_at.getTime()) / 60000)))}) ${PAUSE_REASONS[p.reason]}${p.note ? ` « ${p.note} »` : ''}`).join(' · ')}</span>}
        </div>
        <Link className="btn" href="/parent/a-faire">‹ À faire</Link>
      </div>
    }>
      {redo && (redo.canRequest || redo.requested) && <section id="refaire" className="card !py-3 flex flex-col gap-3" data-redo={redo.requested ? 'demande' : 'possible'}>
        {refaire && refaire !== 'ok' && refaire !== 'annule' && <p role="alert" className="m-0 rounded-xl bg-warm-soft text-warm-dark px-4 py-2 text-sm">{refaire}</p>}
        {redo.requested ? <>
          <div className="flex flex-wrap items-center gap-3">
            <strong className="text-lg">À refaire</strong>
            <span className="text-sm">Demandé le {day(redo.requested.at)}. {student.first_name} refait d’abord une série d’exercices, puis l’évaluation (autre sujet){redo.requested.after ? ` à partir du ${day(redo.requested.after)}` : ''}. {sentBack ? 'Cette copie n’est pas notée.' : 'Cette copie ne compte plus dans la meilleure note.'}</span>
          </div>
          {redo.requested.note && <span className="text-sm muted">Votre mot : « {redo.requested.note} »</span>}
          {redo.requested.canCancel && <form action={cancelRedoAction}><input type="hidden" name="attempt" value={a.id} /><button className="btn btn-sm" type="submit">Annuler la demande</button></form>}
        </> : <details className="group" open={refaire === 'annule' ? false : undefined}>
          <summary className="flex flex-wrap items-center gap-3 cursor-pointer list-none">
            <span className="btn btn-sm">Faire refaire</span>
            <Info label="Ce que ça fait" tip={`${graded ? 'La copie reste dans l’historique mais ne compte plus.' : 'Sans la noter : elle reste dans l’historique, non notée.'} ${student.first_name} refait une série d’exercices, puis l’évaluation sur l’autre sujet.`} />
          </summary>
          <form action={requestRedoAction} className="flex flex-col gap-3 pt-3" data-redo-form>
            <input type="hidden" name="attempt" value={a.id} />
            <fieldset className="m-0 p-0 border-0 flex flex-wrap gap-x-5 gap-y-2 text-sm"><legend className="font-semibold mb-1">Nouvelle évaluation possible <Info label="Pourquoi attendre" tip="Conseillé : pas le jour même. Repasser aussitôt mesure surtout la correction qu’on vient de lire ; réviser puis laisser passer au moins une nuit aide à retenir. Dans tous les cas, une série d’exercices d’abord." /></legend>
              <label className="flex items-center gap-2"><input type="radio" name="when" value="maintenant" />immédiatement</label>
              <label className="flex items-center gap-2"><input type="radio" name="when" value="demain" defaultChecked />dès demain</label>
              <label className="flex items-center gap-2"><input type="radio" name="when" value="delai" />dans {student.settings.retry_delay_days} jour{student.settings.retry_delay_days > 1 ? 's' : ''} (délai habituel)</label>
            </fieldset>
            <label className="flex flex-col gap-1 text-sm font-semibold">Un mot pour {student.first_name} (facultatif)<input className="field" name="note" maxLength={300} placeholder="Prends ton temps et relis-toi." /></label>
            <button className="btn btn-primary self-start" type="submit">Demander de refaire</button>
          </form>
        </details>}
      </section>}
      {!graded && !a.proposal && <p className="m-0 rounded-xl bg-soft px-4 py-3 text-sm">Pas encore de proposition de Claude pour cette copie : vous pouvez l’exporter depuis la page précédente, ou corriger vous-même avec le corrigé et le barème.</p>}
      {erreur && <p role="alert" className="m-0 rounded-xl bg-warm-soft text-warm-dark px-4 py-3 text-sm">{erreur === 'motif' ? 'Indiquez le motif de la modification.' : `Points invalides pour ${erreur.toUpperCase()}.`}</p>}

      {!sentBack && <GradeForm action={validateGrade} graded={graded} firstName={student.first_name}
        maxima={Object.fromEntries(qs.map(q => [q.id, q.points ?? 0]))}
        autoTotal={0}>
        <input type="hidden" name="attempt" value={a.id} />
        {variant.texts.map(t => <SupportTextView key={t.id} t={t} />)}
        {qs.map(q => {
          const auto = !!a.auto_scores && q.id in a.auto_scores;
          return (
            <section key={q.id} className="card flex flex-col gap-3">
              <div className="flex flex-wrap justify-between gap-2"><strong>{q.id.toUpperCase()} · <RichText text={q.prompt} /></strong><span className="pill bg-soft text-ink-2">/ {q.points}</span></div>
              {q.figure && <FigureView f={q.figure} />}
              <div className="rounded-lg border border-line px-3 py-2"><span className="lbl">Réponse de l’élève</span><p className="m-0 mt-1 whitespace-pre-wrap">{q.type === 'qcm' && q.options ? <RichText text={q.options[Number(a.answers[q.id])] ?? '—'} /> : <MathText text={a.answers[q.id] || '—'} />}</p></div>
              {scr[q.id] && <div className="rounded-lg border border-dashed border-[#F5C26B] bg-[#FFFBEB] px-3 py-2" data-copy-scratch><span className="lbl text-[#7A5B12]">Son brouillon (non noté)</span><ScratchView s={scr[q.id]} className="mt-1" /></div>}
              <div className="flex flex-wrap gap-3 text-sm">
                <div className="flex-[1_1_300px] rounded-lg bg-brand-soft px-3 py-2 text-brand-ink"><strong>Corrigé : </strong><RichText text={q.solution} /></div>
                {q.rubric && <div className="flex-[1_1_300px] rounded-lg bg-soft px-3 py-2"><strong>Barème : </strong><RichText text={q.rubric} /></div>}
              </div>
              {auto ? (
                <div className="flex flex-wrap gap-3 items-end">
                  <label className="flex flex-col gap-1 text-sm font-semibold w-36">Points (automatique)
                    <input className="field" name={`p_${q.id}`} inputMode="decimal" required defaultValue={String(graded && a.scores ? a.scores[q.id] ?? a.auto_scores![q.id] : a.auto_scores![q.id]).replace('.', ',')} />
                  </label>
                  <span className="muted text-sm flex-[1_1_300px] pb-2.5">Corrigée automatiquement ({String(a.auto_scores![q.id]).replace('.', ',')} / {q.points}). Ajustez si la réponse mérite des points partiels (par exemple une petite faute).</span>
                </div>
              ) : (
                <div className="flex flex-wrap gap-3 items-end">
                  <label className="flex flex-col gap-1 text-sm font-semibold w-36">Points {!graded && a.proposal?.[q.id] ? '(proposés)' : ''}
                    <input className="field" name={`p_${q.id}`} inputMode="decimal" required aria-describedby={`max_${q.id}`} defaultValue={val(q.id)?.toString().replace('.', ',') ?? ''} />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-semibold flex-[1_1_360px]">Commentaire pour l’élève
                    <input className="field" name={`c_${q.id}`} defaultValue={com(q.id) ?? ''} />
                  </label>
                </div>
              )}
            </section>
          );
        })}
        <section className="card flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">Mot général pour {student.first_name} (facultatif)
            <textarea className="field min-h-20" name="general" defaultValue={(graded ? a.feedback?.general : a.proposal?.general?.comment) ?? ''} />
          </label>
          {graded && <label className="flex flex-col gap-1 text-sm font-semibold">Motif de la modification (obligatoire, reste tracé dans le journal)<input className="field" name="motif" maxLength={300} /></label>}
        </section>
      </GradeForm>}
    </Screen>
  );
}
