import { requireStudent } from '@/lib/access';
import { Shell } from '@/components/Shell';
import { nameFonts } from './fonts';
import { runningEval } from '@/lib/evaluation';
import { EvalBanner } from '@/components/EvalBanner';

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const { student } = await requireStudent();
  const ev = await runningEval(student.id);
  return (
    <Shell role="Élève" theme={student.settings.theme} nameStyle={student.settings.name_style} fontClass={nameFonts} nav={[
      { href: '/eleve', label: 'Aujourd’hui', icon: 'today', exact: true },
      { href: '/eleve/parcours', label: 'Mes cours', short: 'Cours', icon: 'courses' },
      { href: '/eleve/resultats', label: 'Mes résultats', short: 'Résultats', icon: 'results' },
      { href: '/eleve/dossier', label: 'Mon dossier scolaire', short: 'Dossier', icon: 'record' },
      { href: '/eleve/theme', label: 'Mon espace', short: 'Thème', icon: 'space' },
    ]} user={{ name: student.first_name, sub: student.level_name }}>
      {ev && <EvalBanner courseId={ev.courseId} deadline={ev.deadline ? ev.deadline.getTime() : null} paused={ev.paused} />}
      {children}
    </Shell>
  );
}
