// Saisie d'une réponse dans un test : champ texte, ou champ maths (MathLive, <math-field>) sur les questions de maths.
export async function fillAnswer(p, qid, value) {
  const loc = p.locator(`[aria-label="Ta réponse à ${qid}"]`).first();
  await loc.waitFor();
  if (await loc.evaluate(e => e.tagName) === 'MATH-FIELD') {
    await loc.evaluate((e, v) => { e.setValue(v.replace(/×/g, '*').replace(/[−–]/g, '-'), { format: 'ascii-math' }); e.dispatchEvent(new Event('input', { bubbles: true })); }, value);
  } else await loc.fill(value);
}
/** Valeur affichée d'une réponse (champ texte ou champ maths), signe moins normalisé. */
export async function answerValue(p, qid) {
  const loc = p.locator(`[aria-label="Ta réponse à ${qid}"]`).first();
  const v = await loc.evaluate(e => e.tagName === 'MATH-FIELD' ? e.getValue('ascii-math') : e.value);
  return v.replace(/[−–]/g, '-');
}
