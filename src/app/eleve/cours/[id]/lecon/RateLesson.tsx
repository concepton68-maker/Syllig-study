'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { REASONS, STAR_LABELS } from '@/lib/ratings-core';
import { rateLesson } from './actions';

// « Tu as compris cette leçon ? » (maquette validée le 07/12/2026, RM-CRS-038) : 5 étoiles, raisons facultatives à 3 étoiles ou moins.
// Une seule question, une action évidente ; « Plus tard » la referme (elle revient à la prochaine ouverture de la leçon).
const Star = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true"><path d="M12 2.6l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17.2l-5.9 3.2 1.3-6.5L2.5 9.4l6.6-.8z" fill={on ? '#E8A317' : 'var(--color-line-strong, #cfd5e3)'} /></svg>
);

export function RateLesson({ courseId, exercisesHref, ask, points = false, children }: { courseId: string; exercisesHref: string; ask: boolean; points?: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [why, setWhy] = useState<string[]>([]);
  const [closed, setClosed] = useState(false);
  const [pending, start] = useTransition();
  if (!ask || closed) return <>{children}</>;   // sans question (ou « Plus tard ») : la suite habituelle
  const shown = hover || stars;
  const send = () => start(async () => { await rateLesson(courseId, stars, stars <= 3 ? why : []); router.push(exercisesHref); });
  return (
    <section className="rounded-2xl border-2 border-brand px-5 py-5 flex flex-col items-center gap-3 text-center" aria-labelledby="rate-q" data-rate>
      <p className="m-0 text-[15px]" data-rate-done><strong>Leçon terminée, bravo !</strong>{points && <strong className="text-brand-dark"> +50 points de progrès.</strong>}</p>
      <h3 id="rate-q" className="text-xl font-bold m-0">Tu as compris cette leçon ?</h3>
      <div role="radiogroup" aria-label="Note de 1 à 5 étoiles" className="flex gap-1" onPointerLeave={() => setHover(0)}>
        {STAR_LABELS.map((l, i) => (
          <button key={i} type="button" role="radio" aria-checked={stars === i + 1} aria-label={`${i + 1} étoile${i ? 's' : ''} : ${l}`} data-star={i + 1}
            className="w-12 h-12 grid place-items-center rounded-lg" onPointerEnter={() => setHover(i + 1)} onClick={() => setStars(i + 1)}>
            <Star on={i < shown} />
          </button>
        ))}
      </div>
      <p className="m-0 text-sm muted min-h-5" aria-live="polite">{shown ? STAR_LABELS[shown - 1] : 'Touche les étoiles'}</p>
      {stars > 0 && stars <= 3 && <div className="flex flex-col items-center gap-2" data-rate-why>
        <span className="font-semibold text-[15px]">Qu’est-ce qui était difficile ?</span>
        <div className="flex flex-wrap justify-center gap-2">
          {REASONS.map(r => { const on = why.includes(r.id); return (
            <button key={r.id} type="button" aria-pressed={on} data-reason={r.id} onClick={() => setWhy(w => on ? w.filter(x => x !== r.id) : [...w, r.id])}
              className={`rounded-full px-3.5 min-h-10 text-sm font-semibold border-[1.5px] ${on ? 'bg-brand border-brand text-white' : 'bg-white border-line text-ink'}`}>{r.label}</button>); })}
        </div>
      </div>}
      {stars > 0 && <button type="button" className="btn btn-primary min-h-[52px] px-7" disabled={pending} onClick={send} data-rate-send>{pending ? 'Un instant…' : 'Continuer vers les exercices'}</button>}
      <button type="button" className="text-sm muted font-medium" onClick={() => setClosed(true)} data-rate-later>Plus tard</button>
    </section>
  );
}
