import Link from 'next/link';
import { AiButton } from '@/app/parent/a-faire/AiButton';
import { sql } from '@/lib/db';
import { PaneScreen, Panes, Pane } from '@/components/Layout';
import { BulkBar, BulkCheck } from '@/components/Bulk';
import { LEVEL_CATALOG, subjectsFor } from '@/lib/levels-catalog';
import { PickList } from '@/components/PickList';
import { RowMenu, MenuPanel, MenuAction } from '@/components/RowMenu';
import { ChevronRight } from 'lucide-react';
import { aiOverview } from '@/lib/ai';
import { retainAction, excludeAction, activateAction, proposeAiAction, proposeImportAction, deactivateAction, removeAction, addLevelAction, addSubjectAction, addChapterAction, addCourseAction, renameAction, importProgrammeAction } from './actions';

export const metadata = { title: 'Programmes' };
export const dynamic = 'force-dynamic';

type Lvl = { code: string; name: string; cycle: string | null; active: boolean; subjects: number; courses: number; published: number; students: number };
type Appr = 'retenu' | 'ecarte' | 'a_decider';
type Sub = { id: number; name: string; active: boolean; courses: number; published: number; approval: Appr };
type Chap = { id: number; subject_id: number; name: string; active: boolean; approval: Appr };
type Co = { id: number; chapter_id: number; title: string; code: string | null; published: boolean; draft: boolean; approval: Appr; own: Appr };

const DEACT = (f: boolean) => `Désactiver {n} ? ${f ? 'Elles' : 'Ils'} ne seront plus visibles pour les élèves ; rien n’est effacé.`;
const REMOVE = 'Supprimer {n} ? Ce qui a déjà servi (cours rédigés, élèves inscrits ou qui ont commencé) sera seulement désactivé : les notes et le dossier scolaire restent.';
const BULK = (feminine = false) => [
  { label: 'Activer', action: activateAction },
  { label: 'Désactiver', action: deactivateAction, confirm: DEACT(feminine) },
  { label: 'Supprimer', action: removeAction, tone: 'danger' as const, confirm: REMOVE },
];
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;
// feu vert du propriétaire (RM-CRS-021) : une pastille courte par ligne, Retenir / Écarter dans « ⋯ » et dans la barre groupée
const EXCLUDE = 'Écarter {n} ? Ni rédigé, ni relu, ni corrigé, ni montré aux élèves (réversible : Retenir).';
const APPROVE = [
  { label: 'Retenir', action: retainAction, tone: 'primary' as const },
  { label: 'Écarter', action: excludeAction, confirm: EXCLUDE },
];
const APPR: Record<Appr, [string, string]> = { retenu: ['retenu', 'bg-[#E7F8EE] text-[#1B5E3A]'], ecarte: ['écarté', 'bg-soft text-ink-2'], a_decider: ['à décider', 'bg-warm-soft text-warm-dark'] };
const ApprPill = ({ a, inherited }: { a: Appr; inherited?: string }) =>
  <span className={`pill-xs shrink-0 ${APPR[a][1]}`} data-approval={a} data-tip={`${a === 'retenu' ? 'Feu vert : le circuit peut le rédiger, le relire et le corriger' : a === 'ecarte' ? 'Écarté : ni rédigé, ni relu, ni montré aux élèves' : 'Pas encore de feu vert : rien n’est rédigé ni relu'}${inherited ? ` (${inherited})` : ''}`}>{APPR[a][0]}</span>;

// Niveaux, matières, chapitres et cours (maquette validée le 28/11/2026) : ajouter, renommer, activer, désactiver, supprimer, importer
export default async function Programmes({ searchParams }: { searchParams: Promise<{ niveau?: string; fait?: string; erreur?: string }> }) {
  const sp = await searchParams;
  const levels = await sql<Lvl[]>`
    select l.code, l.name, l.cycle, l.active,
      (select count(*)::int from subjects s where s.level_code = l.code and s.removed_at is null) as subjects,
      (select count(*)::int from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id
         where s.level_code = l.code and c.removed_at is null and ch.removed_at is null and s.removed_at is null) as courses,
      (select count(distinct c.id)::int from courses c join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id
         join course_versions v on v.course_id = c.id and v.status = 'published' where s.level_code = l.code and c.removed_at is null and ch.removed_at is null and s.removed_at is null) as published,
      (select count(*)::int from students st where st.level_code = l.code) as students
    from levels l where l.removed_at is null order by l.position, l.name`;
  const cur = levels.find(l => l.code === sp.niveau) ?? levels[0];
  const subs = cur ? await sql<Sub[]>`
    select s.id, s.name, s.active, s.approval,
      (select count(*)::int from courses c join chapters ch on ch.id = c.chapter_id where ch.subject_id = s.id and c.removed_at is null and ch.removed_at is null) as courses,
      (select count(distinct c.id)::int from courses c join chapters ch on ch.id = c.chapter_id join course_versions v on v.course_id = c.id and v.status = 'published'
         where ch.subject_id = s.id and c.removed_at is null and ch.removed_at is null) as published
    from subjects s where s.level_code = ${cur.code} and s.removed_at is null order by s.position, s.name` : [];
  const chaps = subs.length ? await sql<Chap[]>`select id, subject_id, name, active, approval from chapters where subject_id in ${sql(subs.map(s => s.id))} and removed_at is null order by position, name` : [];
  const cos = chaps.length ? await sql<Co[]>`select c.id, c.chapter_id, c.title, c.code, (select approval from course_approval a where a.id = c.id) as approval, c.approval as own,
      exists (select 1 from course_versions v where v.course_id = c.id and v.status = 'published') as published,
      exists (select 1 from course_versions v where v.course_id = c.id and v.status = 'draft') as draft
    from courses c where c.chapter_id in ${sql(chaps.map(c => c.id))} and c.removed_at is null order by c.position` : [];
  const niv = cur?.code ?? '';
  // niveaux de la liste officielle pas encore présents (un niveau supprimé peut être rétabli)
  const present = new Set(levels.map(l => l.code));
  const missing = LEVEL_CATALOG.filter(l => !present.has(l.code));
  // matières de la liste du niveau, pas encore présentes
  const freeSubjects = subjectsFor(niv).filter(n => !subs.some(s => s.name === n));
  const aiProg = (await aiOverview()).ready.programme;
  const off = (a: boolean) => a ? '' : 'opacity-55';
  const offPill = (a: boolean) => a ? null : <span className="pill-xs bg-soft text-muted" data-tip="Désactivé : invisible pour les élèves, rien n’est effacé">off</span>;
  const Check = ({ formId, value, label }: { formId: string; value: string | number; label: string }) =>
    <label className="row-check"><BulkCheck formId={formId} value={value} label={label} /></label>;
  // « ⋯ » d'un niveau, d'une matière ou d'un chapitre : Renommer, Activer ou Désactiver, Supprimer
  const Menu = ({ kind, id, name, active, choices, feminine, approval }: { kind: string; id: string | number; name: string; active: boolean; choices?: string[]; feminine?: boolean; approval?: Appr }) => {
    const fields = { kind, niveau: niv, ids: id };
    return (
      <RowMenu>
        {approval && approval !== 'retenu' && <MenuAction action={retainAction} fields={fields} label="Retenir" />}
        {approval && approval !== 'ecarte' && <MenuAction action={excludeAction} fields={fields} label="Écarter" confirm={EXCLUDE.replace('{n}', `« ${name} »`)} />}
        <MenuPanel label="Renommer">
          <form action={renameAction} className="gap-1.5 items-center">
            <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} /><input type="hidden" name="niveau" value={niv} />
            {choices ? <select className="field !min-h-9 !py-1 text-sm flex-1 min-w-0" name="name" defaultValue={name} aria-label="Nouveau nom">
              {[name, ...choices].map(n => <option key={n}>{n}</option>)}</select>
              : <input className="field !min-h-9 !py-1 text-sm flex-1 min-w-0" name="name" defaultValue={name} aria-label="Nouveau nom" required />}
            <button className="btn btn-sm btn-primary" type="submit">OK</button></form>
        </MenuPanel>
        {active ? <MenuAction action={deactivateAction} fields={fields} label="Désactiver" confirm={DEACT(!!feminine).replace('{n}', `« ${name} »`)} />
          : <MenuAction action={activateAction} fields={fields} label="Activer" />}
        <MenuAction action={removeAction} fields={fields} label="Supprimer" danger confirm={REMOVE.replace('{n}', `« ${name} »`)} />
      </RowMenu>
    );
  };
  // ligne dépliable : case et « ⋯ » posées sur la ligne, hors du <summary> (un clic dessus ne replie rien)
  const Fold = ({ group, check, menu, line, children, attrs, indent = 0 }: { group: string; check: React.ReactNode; menu: React.ReactNode; line: React.ReactNode; children: React.ReactNode; attrs: Record<string, string>; indent?: number }) => (
    <div className="relative border-t border-soft first:border-t-0" {...attrs}>
      <details className={group === 'subject' ? 'group/subject' : 'group/chapter'} {...{ [`data-${group}-details`]: '' }}>
        <summary className="flex items-center gap-2 min-h-[44px] pr-[52px] cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:bg-surface-2/60" style={{ paddingLeft: 44 + indent }}>
          <ChevronRight size={16} aria-hidden="true" className={`shrink-0 muted transition-transform ${group === 'subject' ? 'group-open/subject:rotate-90' : 'group-open/chapter:rotate-90'}`} />
          {line}
        </summary>
        {children}
      </details>
      <span className="absolute top-[12px]" style={{ left: 12 + indent }}>{check}</span>
      <span className="absolute right-2 top-[5px]">{menu}</span>
    </div>
  );
  const STATUS = (c: Co) => c.published ? <span className="pill-xs bg-brand-soft text-brand-dark">publié</span>
    : c.draft ? <span className="pill-xs bg-warm-soft text-warm-dark">à relire</span> : <span className="pill-xs bg-soft text-muted">à rédiger</span>;
  const AddInline = ({ label, kind, action, field, id, aria, placeholder }: { label: string; kind: string; action: (f: FormData) => Promise<void>; field: string; id: number; aria: string; placeholder: string }) => (
    <details className="py-1" {...{ [`data-add-${kind}`]: '' }}>
      <summary className="inline-block text-[13px] font-semibold text-brand-dark cursor-pointer list-none [&::-webkit-details-marker]:hidden py-1.5">{label}</summary>
      <form action={action} className="flex gap-1.5 max-w-[460px] pb-1"><input type="hidden" name="niveau" value={niv} /><input type="hidden" name={field} value={id} />
        <input className="field !min-h-8 !py-0.5 text-[13px] flex-1 min-w-0" name="name" placeholder={placeholder} aria-label={aria} required />
        <button className="btn btn-sm" type="submit">Ajouter</button></form>
    </details>
  );
  return (
    <PaneScreen top={<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <h1 className="m-0 text-[22px] font-bold">Programmes</h1>
      <span className="flex-1" />
      <span data-add-menu><RowMenu trigger="+ Ajouter" triggerClass="btn btn-sm btn-primary" width={360}>
        <MenuPanel label="Des niveaux" bare>
          {missing.length ? <PickList id="add-levels" title="Niveaux à ajouter" nounPlural="niveaux" action={addLevelAction} hidden={{ niveau: niv }}
            items={missing.map(l => ({ value: l.code, label: l.name, group: l.cycle }))} />
            : <span className="block px-3 py-2.5 text-sm muted">Tous les niveaux sont déjà là.</span>}
        </MenuPanel>
        {cur && <MenuPanel label={`Des matières en ${cur.name}`} bare>
          {freeSubjects.length ? <PickList id="add-subjects" title={`Matières à ajouter en ${cur.name}`} nounPlural="matières" action={addSubjectAction} hidden={{ niveau: niv }}
            items={freeSubjects.map(n => ({ value: n, label: n }))} />
            : <span className="block px-3 py-2.5 text-sm muted">Toutes les matières de la liste sont là.</span>}
        </MenuPanel>}
        <MenuPanel label="Un programme (fichier)">
          <form action={importProgrammeAction} className="flex-col gap-2" data-import-programme>
            <input type="hidden" name="niveau" value={niv} />
            <span className="muted text-xs" data-tip="Niveau, matières, chapitres et cours. Ce qui existe déjà ne change pas.">Fichier <code>programme.json</code></span>
            <input type="file" name="file" accept=".json,application/json" className="text-xs" aria-label="Fichier programme" />
            <button className="btn btn-primary btn-sm self-start" type="submit">Importer</button></form>
        </MenuPanel>
      </RowMenu></span>
      {sp.fait && <p role="status" className="basis-full m-0 rounded-xl bg-brand-soft text-brand-ink px-4 py-2 text-sm" data-done>{sp.fait}</p>}
      {sp.erreur && <p role="alert" className="basis-full m-0 rounded-xl bg-warm-soft text-warm-dark px-4 py-2 text-sm">{sp.erreur}</p>}
    </div>}>
      <Panes>
        <Pane className="flex-[1_1_300px] lg:max-w-[330px]">
          <section className="card !p-0 flex flex-col" aria-label="Niveaux" data-levels>
            {levels.map(l => (
              <div key={l.code} className={`row-line !pl-3 !pr-2 ${l.code === niv ? 'bg-brand-soft' : ''}`} data-level={l.code} aria-current={l.code === niv ? 'true' : undefined}>
                <Check formId="bulk-levels" value={l.code} label={l.name} />
                <Link href={`/contenu/programmes?niveau=${l.code}`} className={`flex-1 min-w-0 truncate no-underline text-ink font-semibold py-2 ${off(l.active)}`}>{l.name}</Link>
                {offPill(l.active)}
                <span className="row-count" data-tip={`${l.published} cours publiés sur ${l.courses} · ${plural(l.subjects, 'matière')} · ${plural(l.students, 'élève')}`}>{l.published}/{l.courses}</span>
                <Menu kind="level" id={l.code} name={l.name} active={l.active} />
              </div>
            ))}
            <div className="p-1.5 border-t border-line"><BulkBar compact formId="bulk-levels" noun="niveau" hidden={{ kind: 'level', niveau: niv }} actions={BULK()} /></div>
          </section>
        </Pane>
        <Pane className="flex-[999_1_520px]">
          {cur && cur.courses === 0 && subjectsFor(niv).length > 0 && <section className="card flex flex-col gap-3 !p-4" data-empty-programme={niv}>
            <strong className="text-[17px]">{cur.name} n’a pas encore de programme</strong>
            <div className="grid gap-3 md:grid-cols-2">
              <form action={proposeAiAction} className="flex flex-col gap-1.5 p-3 rounded-2xl border-2 border-brand bg-brand-soft" data-propose-ai>
                <input type="hidden" name="niveau" value={niv} />
                <strong data-tip="Matières, chapitres et cours du programme officiel ; aucune donnée d’élève envoyée. Tu vérifies avant d’ajouter.">Proposé par l’IA</strong>
                {aiProg ? <span className="self-start"><AiButton n={0} label="Proposer le programme" busy="Proposition en cours… (environ 1 minute)" /></span>
                  : <span className="text-sm muted">Aucune IA prête : <Link href="/contenu/ia">configurer l’IA</Link>.</span>}
              </form>
              <div className="flex flex-col gap-1.5 p-3 rounded-2xl border border-line-strong" data-propose-claude>
                <strong data-tip="La consigne se télécharge ; tu la donnes à Claude ; tu importes sa réponse ici, puis tu vérifies.">Préparé par Claude (sans clé)</strong>
                <span className="flex flex-wrap gap-2">
                  <a className="btn btn-sm" href={`/api/contenu/programme-consigne?niveau=${niv}`} download data-consigne>Consigne</a>
                  <details className="relative"><summary className="btn btn-sm cursor-pointer list-none">Importer sa réponse</summary>
                    <form action={proposeImportAction} className="absolute left-0 z-20 mt-1 w-[min(340px,calc(100vw-48px))] flex flex-col gap-2 bg-white border border-line rounded-xl p-3 shadow-lg text-sm" data-import-reply>
                      <input type="hidden" name="niveau" value={niv} />
                      <input type="file" name="file" accept=".json,.txt,application/json,text/plain" className="text-xs" aria-label="Fichier de réponse" />
                      <textarea name="text" className="field text-xs min-h-24" placeholder="ou colle la réponse : { &quot;subjects&quot;: [ … ] }" aria-label="Réponse de Claude" />
                      <button className="btn btn-primary btn-sm self-start" type="submit">Vérifier la proposition</button></form></details>
                </span>
              </div>
            </div>
          </section>}
          {cur && <section className="card !p-0 flex flex-col" aria-label={`Matières de ${cur.name}`} data-subjects>
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-line">
              <strong className="mr-auto">{cur.name}</strong>
              {subs.length > 0 && <BulkBar compact formId="bulk-subjects" noun="matière" feminine hidden={{ kind: 'subject', niveau: niv }} actions={[...APPROVE, ...BULK(true)]} />}
            </div>
            {subs.length === 0 && <span className="muted text-sm p-4">Aucune matière : « + Ajouter ».</span>}
            {subs.map(s => {
              const sc = chaps.filter(c => c.subject_id === s.id);
              const sco = cos.filter(c => sc.some(ch => ch.id === c.chapter_id));
              return (
                <Fold key={s.id} group="subject" attrs={{ 'data-subject': s.name }}
                  check={<Check formId="bulk-subjects" value={s.id} label={s.name} />}
                  menu={<Menu kind="subject" id={s.id} name={s.name} active={s.active} choices={freeSubjects} feminine approval={s.approval} />}
                  line={<><span className={`flex-1 min-w-0 truncate font-semibold ${off(s.active)}`}>{s.name}</span>{offPill(s.active)}<ApprPill a={s.approval} />
                    <span className="row-count" data-tip={`${s.published} cours publiés sur ${s.courses} · ${plural(sc.length, 'chapitre')}`}>{s.published}/{s.courses}</span></>}>
                  <div className="pl-[44px] pr-2 pb-2 flex flex-col">
                    {sc.map(ch => {
                      const cc = cos.filter(c => c.chapter_id === ch.id);
                      return (
                        <Fold key={ch.id} group="chapter" attrs={{ 'data-chapter': ch.name }}
                          check={<Check formId={`bulk-ch-${s.id}`} value={ch.id} label={ch.name} />}
                          menu={<Menu kind="chapter" id={ch.id} name={ch.name} active={ch.active} approval={ch.approval === 'a_decider' ? s.approval : ch.approval} />}
                          line={<><span className={`flex-1 min-w-0 truncate text-[13.5px] font-medium ${off(ch.active)}`}>{ch.name}</span>{offPill(ch.active)}
                            <ApprPill a={ch.approval === 'a_decider' ? s.approval : ch.approval} inherited={ch.approval === 'a_decider' && s.approval !== 'a_decider' ? 'comme la matière' : undefined} />
                            <span className="row-count">{cc.filter(c => c.published).length}/{cc.length}</span></>}>
                          <ul className="list-none m-0 p-0 pl-[44px] flex flex-col">
                            {cc.map(c => <li key={c.id} className="flex items-center gap-2.5 min-h-[38px] border-t border-soft text-[13.5px]" data-course={c.title}>
                              <Check formId={`bulk-co-${s.id}`} value={c.id} label={c.title} />
                              <span className="flex-1 min-w-0 truncate" data-tip={c.title.length > 24 ? c.title : undefined}>{c.title}</span>
                              <ApprPill a={c.approval} inherited={c.own === 'a_decider' && c.approval !== 'a_decider' ? 'comme son chapitre ou sa matière' : undefined} />{STATUS(c)}
                              <RowMenu>
                                {c.approval !== 'retenu' && <MenuAction action={retainAction} fields={{ kind: 'course', niveau: niv, ids: c.id }} label="Retenir" />}
                                {c.approval !== 'ecarte' && <MenuAction action={excludeAction} fields={{ kind: 'course', niveau: niv, ids: c.id }} label="Écarter" confirm={EXCLUDE.replace('{n}', `« ${c.title} »`)} />}
                                <MenuAction action={removeAction} fields={{ kind: 'course', niveau: niv, ids: c.id }} label="Retirer du programme" danger confirm={`Retirer « ${c.title} » du programme ? Il ne sera plus proposé aux élèves ; l’historique de ceux qui l’ont fait est gardé.`} />
                              </RowMenu></li>)}
                          </ul>
                          <div className="pl-[44px]"><AddInline label="+ cours" kind="course" action={addCourseAction} field="chapter" id={ch.id} aria={`Nouveau cours dans ${ch.name}`} placeholder="Titre du cours" /></div>
                        </Fold>
                      );
                    })}
                    <AddInline label="+ chapitre" kind="chapter" action={addChapterAction} field="subject" id={s.id} aria={`Nouveau chapitre en ${s.name}`} placeholder="Nom du chapitre" />
                    {sc.length > 0 && <div className="flex flex-col gap-1">
                      <BulkBar compact formId={`bulk-ch-${s.id}`} noun="chapitre" allLabel="Tous les chapitres" hidden={{ kind: 'chapter', niveau: niv }} actions={[...APPROVE, ...BULK()]} />
                      {sco.length > 0 && <BulkBar compact formId={`bulk-co-${s.id}`} noun="cours" allLabel="Tous les cours" hidden={{ kind: 'course', niveau: niv }}
                        actions={[...APPROVE, { label: 'Retirer', action: removeAction, tone: 'danger' as const, confirm: 'Retirer {n} du programme ? Ils ne seront plus proposés aux élèves ; l’historique de ceux qui les ont faits est gardé.' }]} />}
                    </div>}
                  </div>
                </Fold>
              );
            })}
          </section>}
        </Pane>
      </Panes>
    </PaneScreen>
  );
}
