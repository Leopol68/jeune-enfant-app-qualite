// Quiz : le contenu (questions et corrigés) est importé sur l'iPad, jamais publié avec l'application.
import { db } from './db.js';
import { PROTOCOLES_HYGIENE } from './protocoles.js';

const estQuestion = (q) => typeof q?.question === 'string'
  && Array.isArray(q.choix) && q.choix.length >= 2 && q.choix.every((c) => typeof c === 'string')
  && Number.isInteger(q.reponse) && q.reponse >= 0 && q.reponse < q.choix.length;

export async function loadQuiz() {
  const [pack, liens] = await Promise.all([db.getSetting('quizPack'), db.getSetting('kahootLiens')]);
  return PROTOCOLES_HYGIENE.map((p) => {
    const q = pack?.find((x) => x.id === p.id);
    return { ...p, questions: q?.questions || null, kahoot: liens?.[p.id] || '' };
  });
}

export async function importQuiz(file) {
  const data = JSON.parse(await file.text());
  const connus = new Set(PROTOCOLES_HYGIENE.map((p) => p.id));
  if (data?.format !== 'quiz-eaje' || !Array.isArray(data.quiz) || !data.quiz.length
    || !data.quiz.every((q) => connus.has(q.id) && Array.isArray(q.questions) && q.questions.length && q.questions.every(estQuestion))) {
    throw new Error("Ce fichier n'est pas un fichier de quiz valide.");
  }
  await db.setSetting('quizPack', data.quiz);
  // Le fichier peut aussi contenir les liens Kahoot ; ceux saisis sur l'iPad sont gardés sinon.
  const liens = { ...(await db.getSetting('kahootLiens')) };
  for (const q of data.quiz) if (q.kahoot) liens[q.id] = lienKahoot(q.kahoot);
  await db.setSetting('kahootLiens', liens);
  return data.quiz.length;
}

export async function saveLienKahoot(id, saisie) {
  const url = saisie.trim() ? lienKahoot(saisie.trim()) : '';
  const liens = { ...(await db.getSetting('kahootLiens')) };
  if (url) liens[id] = url; else delete liens[id];
  await db.setSetting('kahootLiens', liens);
}

// N'accepte que des adresses https de Kahoot.
function lienKahoot(texte) {
  let url;
  try { url = new URL(texte); } catch { /* adresse illisible */ }
  if (url?.protocol !== 'https:' || !/(^|\.)kahoot\.(it|com)$/.test(url.hostname)) {
    throw new Error('Le lien doit commencer par https:// et mener à kahoot.it ou kahoot.com.');
  }
  return url.href;
}
