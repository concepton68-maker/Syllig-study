'use client';
import { shortOptions } from '@/lib/math-text';
import { RichText } from '@/components/RichText';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { answerCheckpoint, type CheckpointResult } from './actions';
import type { CheckpointPublic } from './state';

export function Checkpoint({ courseId, partIndex, total, initial, onPassed, onAlt }: { courseId: string; partIndex: number; total: number; initial: CheckpointPublic; onPassed?: () => void; onAlt?: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [picked, setPicked] = useState<number | null>(null);
  const [res, setRes] = useState<CheckpointResult | null>(null);
  const [pending, start] = useTransition();

  const choose = (i: number) => {
    if (pending || res?.correct) return;
    setPicked(i);
    start(async () => { const r = await answerCheckpoint(courseId, partIndex, i); setRes(r); if (r?.correct) onPassed?.(); });
  };
  const retry = () => { if (res?.next) setQ(res.next); setPicked(null); setRes(null); };

  return (
    <section aria-label="Point de contrôle" className="card p-7 border-2 border-brand flex flex-col gap-3.5">
      <div className="flex flex-wrap justify-between gap-2">
        <span className="lbl">Point de contrôle · partie {partIndex + 1} sur {total}</span>
        {q.attempt > 0 && <span className="muted text-sm">Nouvelle question</span>}
      </div>
      {q.quote && <p className="prose-lesson italic m-0">« <RichText text={q.quote} /> »</p>}
      <strong className="text-base"><RichText text={q.prompt} /></strong>
      <div className={shortOptions(q.options) ? 'flex flex-wrap gap-2' : 'flex flex-col gap-2'}>
        {q.options.map((o, i) => {
          const chosen = picked === i;
          const cls = chosen && res ? (res.correct ? 'border-brand bg-brand-soft' : 'border-warm bg-warm-soft') : 'border-line-strong bg-white hover:border-brand';
          return (
            <button key={i} type="button" onClick={() => choose(i)} aria-pressed={chosen}
              className={`flex items-center gap-3 min-h-12 px-4 rounded-xl border-[1.5px] text-left font-semibold text-[15px] cursor-pointer ${cls}`} disabled={pending || !!res}>
              <span className="w-[26px] h-[26px] rounded-lg bg-soft inline-flex items-center justify-center text-sm">{String.fromCharCode(65 + i)}</span><span><RichText text={o} /></span>
            </button>
          );
        })}
      </div>
      {res?.correct && (
        <div role="status" className="rounded-xl px-4 py-3 bg-brand-soft text-brand-ink text-sm">
          <strong>Bien vu !</strong> <RichText text={res.message ?? ''} /> <strong>+10 points de progrès.</strong>
          <div className="mt-3"><button className="btn btn-primary" type="button" onClick={() => router.refresh()}>{res.lessonDone ? 'Voir la fiche mémo' : 'Page suivante ›'}</button></div>
        </div>
      )}
      {res && !res.correct && onAlt && q.attempt >= 1 && (
        // deux erreurs à ce point de contrôle : on propose l'autre explication (RM-CRS-041), sans rien imposer
        <div role="status" className="rounded-2xl border-2 border-brand px-4 py-4 flex flex-col items-center gap-2.5 text-center" data-alt-offer>
          <strong className="text-lg">On regarde autrement ?</strong>
          <span className="text-sm text-ink-2">La même idée, expliquée d’une autre façon.</span>
          <button className="btn btn-primary w-full max-w-xs min-h-12" type="button" data-alt-offer-go onClick={onAlt}>Voir l’autre explication</button>
          <button className="text-sm text-ink-2 underline-offset-2 hover:underline" type="button" data-alt-offer-retry onClick={retry}>Réessayer</button>
        </div>
      )}
      {res && !res.correct && !(onAlt && q.attempt >= 1) && (
        <div role="status" className="rounded-xl px-4 py-3 bg-warm-soft text-warm-dark text-sm">
          <strong>Presque !</strong> <RichText text={res.message ?? ''} /> Te tromper ici ne compte pas dans ta note : c’est fait pour apprendre.
          <div className="mt-3"><button className="btn" type="button" onClick={retry}>Réessayer avec une autre question</button></div>
        </div>
      )}
    </section>
  );
}
