import { sql } from './db';
import { qualityRows } from './quality';
import { coverage, levelSubjects, loadLevel, type CoverageCourse } from './attendus';
import { shares, type CovCounts } from './coverage-core';

// Couverture du programme d'un niveau (RM-CRS-028, pourcentages RM-CRS-032) : les cours du niveau avec leur état, puis les comptes.
export type CovCourse = CoverageCourse & { code: string | null; subject: string; declared: unknown; shown: string };

export async function levelCourses(level: string): Promise<CovCourse[]> {
  const courses = await sql<{ id: number; code: string | null; title: string; title_src: string; subject: string; approval: string; declared: unknown; has_content: boolean }[]>`
    select c.id, c.code, c.title, coalesce(c.source_title, c.title) as title_src, coalesce(s.source_name, s.name) as subject, a.approval,
      (select v.document->'attendus' from course_versions v where v.course_id = c.id and v.status in ('published', 'draft') order by v.status = 'published' desc, v.version desc limit 1) as declared,
      exists (select 1 from course_versions v where v.course_id = c.id and v.status in ('published', 'draft')) as has_content
    from courses c join course_approval a on a.id = c.id join chapters ch on ch.id = c.chapter_id join subjects s on s.id = ch.subject_id
    where s.level_code = ${level} and c.removed_at is null order by s.position, ch.position, c.position`;
  const status = new Map((await qualityRows()).map(r => [r.id, r.status]));
  return courses.map(c => ({
    id: c.id, code: c.code, title: c.title_src, shown: c.title, subject: c.subject, declared: c.declared,
    state: (c.approval === 'ecarte' ? 'ecarte' : status.get(c.id) === 'cautionne' ? 'cautionne' : c.has_content ? 'controle' : c.approval === 'retenu' ? 'a_rediger' : 'a_decider') as CoverageCourse['state'],
  }));
}

export type LevelCoverage = { total: ReturnType<typeof shares>; subjects: { matiere: string; s: ReturnType<typeof shares> }[] };

/** null : aucun texte officiel recopié pour ce niveau. */
export async function levelCoverage(level: string, courses?: CovCourse[]): Promise<LevelCoverage | null> {
  if (!loadLevel(level)) return null;
  const cs = courses ?? await levelCourses(level);
  const sum: CovCounts = { cautionne: 0, controle: 0, a_rediger: 0, a_couvrir: 0 };
  const subjects = levelSubjects(level).map(({ matiere }) => {
    const cov = coverage(level, matiere, cs);
    const c: CovCounts = { cautionne: cov?.counts.cautionne ?? 0, controle: cov?.counts.controle ?? 0, a_rediger: cov?.counts.a_rediger ?? 0, a_couvrir: cov?.counts.a_couvrir ?? 0 };
    for (const k of Object.keys(sum) as (keyof CovCounts)[]) sum[k] += c[k];
    return { matiere, s: shares(c) };
  }).filter(x => x.s.total > 0).sort((a, b) => b.s.ecrit - a.s.ecrit || a.matiere.localeCompare(b.matiere, 'fr'));
  const total = shares(sum);
  return total.total ? { total, subjects } : null;
}
