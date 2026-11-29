'use server';
import { revalidatePath } from 'next/cache';
import { requireStudent } from '@/lib/access';
import { practiceLater } from '@/lib/practice';

// « Plus tard » sur la carte du petit entraînement : cachée pour cette compétence jusqu'à demain
export async function practiceLaterAction(form: FormData) {
  const { student } = await requireStudent();
  const course = Number(form.get('course')), skill = String(form.get('skill') ?? '');
  if (!Number.isInteger(course) || !skill || skill.length > 200) return;
  await practiceLater(student.id, course, skill);
  revalidatePath('/eleve');
}
