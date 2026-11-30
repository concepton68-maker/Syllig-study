import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { requireStudent } from '@/lib/access';
import { THEMES, THEME_KINDS, NAME_STYLES, isTheme, isNameStyle } from '@/lib/settings';
import { StudentName } from '@/components/StudentName';
import { PageTitle } from '@/components/Shell';
import { Screen } from '@/components/Layout';

export const metadata = { title: 'Mon espace' };
export const dynamic = 'force-dynamic';

async function choose(form: FormData) {
  'use server';
  const { student } = await requireStudent();
  const t = form.get('theme');
  if (!isTheme(t)) return;
  await sql`update students set settings = settings || ${sql.json({ theme: t })} where id = ${student.id}`;
  revalidatePath('/eleve', 'layout');
  redirect('/eleve/theme?choisi=1');
}

// écriture du prénom (barre du haut, accueil) : un appui pour choisir (RM-AFF-015)
async function chooseName(form: FormData) {
  'use server';
  const { student } = await requireStudent();
  const n = form.get('name_style');
  if (!isNameStyle(n)) return;
  await sql`update students set settings = settings || ${sql.json({ name_style: n })} where id = ${student.id}`;
  revalidatePath('/eleve', 'layout');
  redirect('/eleve/theme?choisi=1');
}

export default async function ThemePage() {
  const { student } = await requireStudent();
  return (
    <Screen top={<PageTitle spark title="Mon espace" sub="Choisis l’écriture de ton prénom et les couleurs de ton espace. Tu peux en changer quand tu veux." />}>
      <section className="flex flex-col gap-3" aria-labelledby="ecriture">
        <h2 id="ecriture" className="text-lg font-semibold m-0">Ton prénom</h2>
        <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(180px,1fr))]">
          {NAME_STYLES.map(n => {
            const on = student.settings.name_style === n.id;
            return (
              <form key={n.id} action={chooseName}>
                <input type="hidden" name="name_style" value={n.id} />
                <button type="submit" data-name-choice={n.id} aria-pressed={on} aria-label={`Écriture ${n.name}`}
                  className={`w-full min-h-[92px] rounded-2xl border-2 bg-white px-4 py-2 flex flex-col items-start justify-center gap-0.5 cursor-pointer ${on ? 'border-brand shadow-lg' : 'border-line hover:border-brand-mid'}`}>
                  <StudentName name={student.first_name} style={n.id} size="preview" />
                  <span className="text-xs font-semibold text-ink-2 flex items-center gap-1.5">{n.name}{on && <span className="pill bg-brand text-white !h-5">choisi</span>}</span>
                </button>
              </form>
            );
          })}
        </div>
      </section>
      {THEME_KINDS.map(k => (
        <section key={k.id} className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold m-0">{k.label}</h2>
          <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(250px,1fr))]">
            {THEMES.filter(t => t.kind === k.id).map(t => {
              const on = student.settings.theme === t.id;
              return (
                <form key={t.id} action={choose}>
                  <input type="hidden" name="theme" value={t.id} />
                  <button type="submit" data-theme={t.id} aria-pressed={on}
                    className={`app w-full text-left rounded-3xl border-2 overflow-hidden flex cursor-pointer transition-transform hover:-translate-y-0.5 ${on ? 'border-brand shadow-lg' : 'border-line hover:border-brand-mid'}`}>
                    <span className="w-14 shrink-0 flex flex-col items-center gap-2 pt-4" style={{ background: 'var(--side-bg)' }} aria-hidden="true">
                      <span className="w-7 h-7 rounded-lg" style={{ background: 'var(--side-accent)' }} />
                      <span className="w-8 h-2.5 rounded-full" style={{ background: 'var(--side-on-bg)' }} />
                      <span className="w-8 h-2.5 rounded-full opacity-40 bg-white" /><span className="w-8 h-2.5 rounded-full opacity-40 bg-white" />
                    </span>
                    <span className="flex-1 p-4 flex flex-col gap-2.5">
                      <span className="flex items-center justify-between gap-2">
                        <strong className="font-[family-name:var(--font-display)] text-[17px] text-brand-ink spark">{t.name}</strong>
                        {on && <span className="pill bg-brand text-white">Ton thème</span>}
                      </span>
                      <span className="text-[13px] text-ink-2 leading-snug">{t.desc}</span>
                      <span className="flex gap-1.5" aria-hidden="true">
                        <span className="w-6 h-6 rounded-full bg-brand" /><span className="w-6 h-6 rounded-full bg-brand-mid" />
                        <span className="w-6 h-6 rounded-full bg-accent" /><span className="w-6 h-6 rounded-full bg-warm-mid" />
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="btn btn-primary pointer-events-none !min-h-9 !text-sm">Bouton</span>
                        <span className="pill bg-brand-soft text-brand-dark">Acquis</span>
                      </span>
                    </span>
                  </button>
                </form>
              );
            })}
          </div>
        </section>
      ))}
    </Screen>
  );
}
