// Explicit, offline families. Keep homographs such as "saw", "leaves",
// "suis" and "lieber" separate. No stemming or stripping arbitrary endings.
function families(regular: string, rows: string) {
  const forms = new Map<string,string>();
  for (const lemma of regular.trim().split(/\s+/u)) if (lemma) forms.set(lemma + 's', lemma);
  for (const row of rows.trim().split(/\n/u)) {
    const [lemma,...variants] = row.trim().split(/\s+/u);
    for (const form of variants) forms.set(form, lemma);
  }
  return forms;
}
const forms = {
  en: families(`
    argument assumption belief book chapter concept condition conclusion contradiction definition
    distinction door example experience explanation friend garden house idea judgment judgement lantern letter
    moment mountain notion object objection perception philosopher principle
    proposition question reason river road room sentence shadow street subject thought
    tree truth village window word
  `,`
    category categories
    child children
    city cities
    criterion criteria
    hypothesis hypotheses
    man men
    memory memories
    phenomenon phenomena
    story stories
    theory theories
    woman women
    write writes wrote written
    speak speaks spoke spoken
    walk walks walked walking
    understand understands understood
    distinguish distinguishes distinguished
    presuppose presupposes presupposed presupposing
    perceive perceives perceived perceiving
  `),
  fr: families(`
    ami amie arbre année argument chapitre chemin chose concept condition conscience contradiction critère
    définition distinction enfant exemple expérience explication fenêtre femme forme homme hypothèse idée
    illusion jardin jour jugement lettre liberté livre maison mémoire mot notion objet objection ontologie perception
    philosophe phénomène principe proposition question raison réalité rivière rue sujet théorie vérité ville
  `,`
    bateau bateaux
    château châteaux
    cheval chevaux
    journal journaux
    écrire écris écrivons écrivez écrivent écrivait écrivaient
    comprendre comprends comprend comprenons comprenez comprennent comprenait comprenaient
    distinguer distingue distinguent distinguait distinguaient
    supposer suppose supposent supposait supposaient
    attendre attends attend attendons attendez attendent attendait attendaient
  `),
  de: families('',`
    argument argumente argumenten arguments
    baum bäume bäumen baumes
    bedingung bedingungen
    begriff begriffe begriffes begriffs
    bewusstsein bewusstseins
    beispiel beispiele beispielen beispiels
    buch bücher büchern buches
    ding dinge dinges
    erkenntnis erkenntnisse erkenntnissen
    familie familien
    fenster fenstern fensters
    frau frauen
    freund freunde freunden freundes
    gedanke gedanken gedankens
    gegenstand gegenstände gegenständen gegenstandes
    grund gründe grundes
    haus häuser häusern hauses
    idee ideen
    kind kinder kindern kindes
    mann männer männern mannes
    mensch menschen
    nacht nächte nächten
    philosophie philosophien
    prinzip prinzipien prinzips
    stadt städte städten
    straße straßen
    theorie theorien
    urteil urteile urteils
    vorstellung vorstellungen
    wahrheit wahrheiten
    wahrnehmung wahrnehmungen
    wort wörter wörtern worte wortes
    schreiben schrieb schrieben schreibt geschrieben
    helfen hilft half halfen geholfen
    warten wartete warteten wartest gewartet
  `),
};

export function readingLemma(word: string, language: string) {
  return language === 'fr' || language === 'de' || language === 'en' ? forms[language].get(word) ?? word : word;
}
