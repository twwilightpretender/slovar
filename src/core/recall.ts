import type {Flashcard} from './flashcards';
import {authoredLesson} from './study';
import {englishNotes} from './lexicon/english-notes';

// Compare spellings, not meanings. Keep accents, vowel length and iota subscripts
// in the primary comparison. A near match is feedback, never an automatic grade.
const clean=(s:string)=>s.normalize('NFC').trim().replace(/\s+/gu,' ').replace(/[’‘ʼ]/gu,"'").toLowerCase();
const unmarked=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'');
// In dictation the whole utterance matters. A comma never introduces
// alternative translations. Keep word-internal apostrophes and decimal parts.
function heardWords(text:string){
 return clean(text).replace(/(\p{N})[.,](?=\p{N})/gu,'$1.')
  .match(/[\p{L}\p{M}]+(?:'[\p{L}\p{M}]+)*|\p{N}+(?:\.\p{N}+)*/gu)?.join(' ')??'';
}
export function checkDictation(input:string,spoken:string):'correct'|'close'|'different'{
 const typed=heardWords(input),target=heardWords(spoken);
 if(!typed||!target)return 'different';
 if(typed===target)return 'correct';
 return unmarked(typed)===unmarked(target)?'close':'different';
}

// Secondary examples often repeat the target expression. Keep them behind
// the reveal in both directions, including on an imported teacher's card.
export function answerParts(answer:string){
 const split=/^([^\n\r]+)\r?\n[ \t]*\r?\n([\s\S]+)$/u.exec(answer);
 return split?.[1].trim()?{meaning:split[1].trim(),example:split[2].trim()}:{meaning:answer,example:''};
}
// A learner can give one Russian gloss without its gender, number or sense
// annotation. Do not split principal parts, example sentences or verb forms.
export function translationVariants(answer:string):string[]{
 const translation=clean(answerParts(answer).meaning);
 const plain=translation.replace(/\s+\([\p{Script=Cyrillic} .-]+\)$/u,'');
 if(!/^[\p{Script=Cyrillic} ,;-]+$/u.test(plain))return [translation];
 return [translation,plain,...plain.split(/[,;]/u).map(s=>s.trim()).filter(Boolean)];
}
export function checkAnswer(input:string,answer:string,prompt=''):'correct'|'close'|'different'{
 const typed=clean(input);
 if(!typed)return 'different';
 const target=clean(answer),accepted=[target,...translationVariants(answer)];
 const subject=clean(prompt).match(/^(\p{L}+) ___/u)?.[1];
 if(subject&&target.startsWith(subject+' '))accepted.push(target.slice(subject.length+1));
 if(prompt.endsWith('(ν)')&&target.endsWith('ε'))accepted.push(target+'ν');
 if(accepted.includes(typed))return 'correct';
 const bare=unmarked(typed);
 return bare&&accepted.some(s=>unmarked(s)===bare)?'close':'different';
}

type Pair=[ru:string,en:string];
const drillNotes:Record<string,Pair>={
 '011':['Présent. Подлежащее задаёт лицо и число, глагол в скобках дан в инфинитиве.','Présent. Match the verb to the person and number of the subject.'],
 '012':['Präsens. У сильных глаголов гласный основы может меняться во 2-м и 3-м лице ед. числа.','Präsens. Strong verbs can change the stem vowel in the second and third person singular.'],
 '013':['Past simple обозначает прошедшее событие. После did ставится начальная форма.','Use the past simple for a past event. After did, use the base form.'],
 '014':['В числе и падеже ориентируйся на помету. Gen. указывает на родительный падеж, acc. на винительный, dat. на дательный, abl. на аблатив.','Gen. means genitive, acc. accusative, dat. dative, abl. ablative and nom. nominative.'],
 '015':['В греческом у существительного меняются окончание и иногда место ударения. В дательном ед. числа проверь подписную йоту.','Check the ending and accent. In the dative singular look for an iota subscript.'],
 '131':['Во множественном числе часто пишется -s или -x. После -s, -x и -z форма обычно не меняется.','The usual plural endings are -s and -x. Words in -s, -x or -z generally keep their spelling.'],
 '132':['Participe passé дан в мужском роде ед. числа. С être обычно согласуется с подлежащим.','The past participle is in the masculine singular. With être it usually agrees with the subject.'],
 '133':['Futur simple. К основе будущего времени в 1-м лице ед. числа прибавляется -ai.','For je, add -ai to the future stem.'],
 '231':['Во множественном числе в Nominativ артикль всегда die. Проверь окончание и возможный умлаут.','The nominative plural always takes die. Check the ending and the umlaut.'],
 '232':['Partizip II входит в Perfekt. У отделяемых глаголов ge- может стоять между приставкой и основой.','Use Partizip II in the perfect. In separable verbs ge- can follow the prefix.'],
 '233':['В Präteritum формы ich и er/sie/es совпадают. У сильных глаголов меняется гласный основы.','In the preterite ich and er/sie/es share a form. Strong verbs change the stem vowel.'],
 '331':['У ряда существительных форма множественного числа особая. Она может даже совпадать с единственным числом.','Some plurals are irregular. They can even look identical to the singular.'],
 '332':['Третья форма глагола нужна после have в Perfect и после be в пассиве.','Use the past participle after have in perfect tenses and after be in the passive.'],
 '333':['Past simple. Для вопроса и отрицания употребляй did и начальную форму глагола.','Use did and the base form for questions and negatives in the past simple.'],
 '431':['Это III склонение. Убери -is из gen. sg., чтобы увидеть основу косвенных падежей.','In the third declension remove -is from the genitive singular to find the stem.'],
 '432':['Форма для «они» в настоящем времени действительного залога. Обрати внимание на гласную перед -nt.','The active present form for “they”. Look at the vowel before -nt.'],
 '433':['Perfectum. В 1-м лице ед. числа действительного залога к основе перфекта добавляется -ī.','For the active perfect first person singular add -ī to the perfect stem.'],
 '531':['Родительный падеж ед. числа помогает найти основу, которая может отличаться от именительного.','The genitive singular helps identify the stem, which can differ from the nominative.'],
 '532':['Инфинитив настоящего времени выражает несовершенный вид. Проверь залог глагола.','The present infinitive has imperfective aspect. Check the voice of the verb.'],
 '533':['Аорист, изъявительное наклонение, 3-е лицо ед. числа. После конечного -ε возможна подвижная ν.','Aorist indicative, third person singular. Movable ν can follow final -ε.'],
};
const both=(example:string):Pair=>[example,example];
const constructions:Record<string,Pair>={
 helfen:['jemandem helfen · Dativ. Ich helfe dem Schüler bei der Aufgabe. После bei тоже Dativ.','jemandem helfen · dative. Ich helfe dem Schüler bei der Aufgabe. The task follows bei + dative.'],
 folgen:['jemandem folgen · Dativ. Ich folge dem Lehrer.','folgen takes the dative. Ich folge dem Lehrer.'],
 zuhören:['jemandem zuhören · Dativ. Ich höre der Lehrerin zu.','zuhören takes the dative. Ich höre der Lehrerin zu.'],
 warten:['auf jemanden warten · auf + Akkusativ. Wir warten auf den Lehrer.','auf jemanden warten · auf + accusative. Wir warten auf den Lehrer.'],
 denken:['denken an + Akkusativ. Sie denkt an den Text.','denken an takes the accusative. Sie denkt an den Text.'],
 lesen:['lesen + Akkusativ. Ich lese den Brief. В мужском роде единственного числа артикль der в винительном падеже принимает форму den.','lesen takes the accusative. Ich lese den Brief. The masculine article der becomes den.'],
 suchen:['suchen + Akkusativ. Ich suche den Schlüssel. Возможен и оборот nach etwas suchen с Dativ.','suchen takes the accusative. Ich suche den Schlüssel. Another option is nach + dative.'],
 verstehen:['verstehen + Akkusativ. Ich verstehe den Satz.','verstehen takes the accusative. Ich verstehe den Satz.'],
 überzeugen:['jemanden von etwas überzeugen. Кого убеждают — Akkusativ, в чём убеждают — von + Dativ. Sie überzeugt mich von ihrer Idee.','jemanden von etwas überzeugen. Use the accusative for the person and von + dative for the idea. Sie überzeugt mich von ihrer Idee.'],
 attendre:['attendre + прямое дополнение. J’attends le train.','attendre takes a direct object. J’attends le train.'],
 chercher:['chercher + прямое дополнение. Je cherche un exemple.','chercher takes a direct object. Je cherche un exemple.'],
 écouter:['écouter + прямое дополнение. J’écoute la radio.','écouter takes a direct object. J’écoute la radio.'],
 aider:both('aider quelqu’un à faire quelque chose. Elle aide son frère à lire. Elle l’aide à lire.'),
 penser:['Penser à — думать о чём-либо. Je pense à ce livre. В вопросе о мнении используют penser de. Que penses-tu de ce livre ?','Use penser à to say what is on your mind. Je pense à ce livre. Use penser de to ask for an opinion. Que penses-tu de ce livre ?'],
 antworten:['jemandem auf etwas antworten · Dativ + auf + Akkusativ. Ich antworte dem Verlag auf seinen Brief.','jemandem auf etwas antworten · dative + auf + accusative. Ich antworte dem Verlag auf seinen Brief.'],
 danken:['jemandem für etwas danken · Dativ + für + Akkusativ. Wir danken der Autorin für den Hinweis.','jemandem für etwas danken · dative + für + accusative. Wir danken der Autorin für den Hinweis.'],
 fragen:['jemanden nach etwas fragen · Akkusativ + nach + Dativ. Ich frage den Fahrer nach dem Weg.','jemanden nach etwas fragen · accusative + nach + dative. Ich frage den Fahrer nach dem Weg.'],
 bitten:['jemanden um etwas bitten · Akkusativ + um + Akkusativ. Sie bittet den Arzt um einen Rat.','jemanden um etwas bitten · two accusatives. Sie bittet den Arzt um einen Rat.'],
 teilnehmen:['an etwas teilnehmen · an + Dativ. Sie nimmt an der Sitzung teil.','an etwas teilnehmen · an + dative. Sie nimmt an der Sitzung teil.'],
 zweifeln:['an etwas zweifeln · an + Dativ. Wir zweifeln an dem Ergebnis.','an etwas zweifeln · an + dative. Wir zweifeln an dem Ergebnis.'],
 'sich erinnern':['sich an etwas erinnern · an + Akkusativ. Ich erinnere mich an den Abend.','sich an etwas erinnern · an + accusative. Ich erinnere mich an den Abend.'],
 répondre:both('répondre à quelqu’un / à quelque chose. Je réponds au professeur. Elle répond à la question.'),
 réfléchir:['réfléchir à quelque chose. Il réfléchit à cette proposition. Здесь речь о размышлении.','réfléchir à quelque chose. Il réfléchit à cette proposition. Here the verb means to think about something.'],
 demander:['demander quelque chose à quelqu’un. Je demande l’heure à Léa. Просьба о действии — demander à quelqu’un de faire quelque chose. Je demande à Léa de venir.','demander quelque chose à quelqu’un. Je demande l’heure à Léa. To request an action, use demander à quelqu’un de faire quelque chose. Je demande à Léa de venir.'],
 'se souvenir':both('se souvenir de quelque chose. Je me souviens de ce jour. Je m’en souviens.'),
 participer:both('participer à quelque chose. Elle participe au débat.'),
 dépendre:both('dépendre de quelque chose. Tout dépend du résultat.'),
 décider:both('décider de faire quelque chose. Nous décidons de rester.'),
 parler:both('parler à quelqu’un de quelque chose. Je parle à Paul de ce livre.'),
 'se rappeler':['se rappeler quelque chose. Перед существительным здесь нет предлога. Je me rappelle ce jour. Je me le rappelle.','se rappeler quelque chose. Use a direct object here. Je me rappelle ce jour. Je me le rappelle.'],
 téléphoner:both('téléphoner à quelqu’un. Je téléphone à ma sœur. Je lui téléphone.'),
 appeler:['appeler quelqu’un. Когда звонишь, у appeler прямое дополнение. J’appelle ma sœur. Je l’appelle.','appeler quelqu’un. Use a direct object for the person you call. J’appelle ma sœur. Je l’appelle.'],
 écrire:both('écrire quelque chose à quelqu’un. Elle écrit une lettre à sa mère. Elle lui écrit.'),
 apprendre:['apprendre à faire — учиться. J’apprends à nager. Apprendre à quelqu’un à faire — обучать. Elle apprend à son fils à nager.','apprendre à faire means to learn. J’apprends à nager. Use apprendre à quelqu’un à faire to mean to teach. Elle apprend à son fils à nager.'],
 réussir:['réussir à faire quelque chose. Il réussit à ouvrir la porte. С существительным возможно прямое дополнение. Elle réussit son examen.','réussir à faire quelque chose. Il réussit à ouvrir la porte. A noun can be a direct object. Elle réussit son examen.'],
 essayer:['essayer de faire — пытаться. Il essaie de lire. Essayer un vêtement — примерять. Elle essaie un manteau.','essayer de faire means to try to do something. Il essaie de lire. To try on clothes, use a direct object. Elle essaie un manteau.'],
 accepter:both('accepter de faire quelque chose. Elle accepte de nous aider.'),
 refuser:both('refuser de faire quelque chose. Il refuse de partir.'),
 plaire:['plaire à quelqu’un. Подлежащее — то, что нравится. Ces livres plaisent à Léa. Ils lui plaisent.','plaire à quelqu’un. The thing that appeals to someone is the subject. Ces livres plaisent à Léa. Ils lui plaisent.'],
 permettre:both('permettre à quelqu’un de faire quelque chose. Ce billet me permet de voyager.'),
 anrufen:['jemanden anrufen · Akkusativ. Ich rufe meinen Bruder an. Ich rufe ihn an.','jemanden anrufen · accusative. Ich rufe meinen Bruder an. Ich rufe ihn an.'],
 erklären:['jemandem etwas erklären · Dativ + Akkusativ. Sie erklärt dem Kind den Satz.','jemandem etwas erklären · dative + accusative. Sie erklärt dem Kind den Satz.'],
 gefallen:['jemandem gefallen · Dativ. Подлежащее — то, что нравится. Die Bücher gefallen ihm.','jemandem gefallen · dative. The thing that appeals to someone is the subject. Die Bücher gefallen ihm.'],
 gehören:['jemandem gehören · Dativ. Das Buch gehört dem Lehrer. Es gehört ihm.','jemandem gehören · dative. Das Buch gehört dem Lehrer. Es gehört ihm.'],
 zustimmen:['jemandem zustimmen · Dativ. Ich stimme der Autorin zu. Ich stimme ihr zu.','jemandem zustimmen · dative. Ich stimme der Autorin zu. Ich stimme ihr zu.'],
 widersprechen:['jemandem widersprechen · Dativ. Er widerspricht dem Zeugen. Er widerspricht ihm.','jemandem widersprechen · dative. Er widerspricht dem Zeugen. Er widerspricht ihm.'],
 erreichen:['jemanden erreichen · Akkusativ. Ich erreiche den Arzt telefonisch.','jemanden erreichen · accusative. Ich erreiche den Arzt telefonisch.'],
 glauben:['jemandem glauben · Dativ — верить кому-либо. Ich glaube dir. An jemanden glauben · an + Akkusativ — верить в кого-либо. Ich glaube an dich.','jemandem glauben · dative means to believe someone. Ich glaube dir. An jemanden glauben · an + accusative means to believe in someone. Ich glaube an dich.'],
 rechnen:['mit etwas rechnen · mit + Dativ — ожидать чего-либо. Wir rechnen mit einer Verspätung.','mit etwas rechnen · mit + dative means to expect something. Wir rechnen mit einer Verspätung.'],
 expliquer:both('expliquer quelque chose à quelqu’un. Il explique le passage à son élève.'),
};
const drillCode=(c:Flashcard)=>authoredLesson(c)?.code.padStart(3,'0')??'';
function article(c:Flashcard){
 const pattern=c.sourceId==='slovar:manual:de'?/^(der|die|das) (\p{Lu}\p{L}+)$/u:
  c.sourceId==='slovar:manual:fr'?/^(le|la|les|un|une) (\p{L}+(?:-\p{L}+)*)$/u:
  c.sourceId==='slovar:manual:grc'?/^(ὁ|ἡ|τό|τὸ) (\p{L}+)$/u:null;
 return pattern?.exec(c.front);
}

export function grammarNote(c:Flashcard,english=false):string{
 const code=drillCode(c),lang=english?1:0;
 if(drillNotes[code])return drillNotes[code][lang];
 if(!code)return '';
 if(authoredLesson(c)?.kind)return answerParts(c.back).example;
 if(c.sourceId==='slovar:manual:en'&&Object.hasOwn(englishNotes,c.front)){
  const note=englishNotes[c.front];
  return typeof note==='string'?note:note[lang];
 }
 if(/^slovar:manual:(de|fr)$/.test(c.sourceId)&&Object.hasOwn(constructions,c.front))return constructions[c.front][lang];
 const a=article(c)?.[1];
 if(!a&&c.sourceId==='slovar:manual:fr'){
  if(c.back.endsWith('(ж. р.)'))return english?'Feminine singular.':'Женский род, ед. число.';
  if(c.back.endsWith('(м. р.)'))return english?'Masculine singular.':'Мужской род, ед. число.';
 }
 if(!a)return '';
 if(a==='les')return english?'Plural. The definite article is les for both genders.':'Множественное число. Для обоих родов определённый артикль les.';
 if(a==='die'&&c.back.includes('(мн. ч.)'))return english?
  'Plural. Nom. die · Acc. die · Dat. den · Gen. der.':'Множественное число. Nom. die · Akk. die · Dat. den · Gen. der.';
 const genders:Record<string,Pair>={
  der:['Мужской род. Nom. der · Akk. den · Dat. dem · Gen. des.','Masculine. Nom. der · Acc. den · Dat. dem · Gen. des.'],
  die:['Женский род. Nom. die · Akk. die · Dat. der · Gen. der.','Feminine. Nom. die · Acc. die · Dat. der · Gen. der.'],
  das:['Средний род. Nom. das · Akk. das · Dat. dem · Gen. des.','Neuter. Nom. das · Acc. das · Dat. dem · Gen. des.'],
 };
 if(genders[a])return genders[a][lang];
 if(['le','un','ὁ'].includes(a))return english?'Masculine singular.':'Мужской род, ед. число.';
 if(['la','une','ἡ'].includes(a))return english?'Feminine singular.':'Женский род, ед. число.';
 return english?'Neuter singular.':'Средний род, ед. число.';
}

// Only use authored lesson slots. Guessing a gap in dictionary quotations can
// change their meaning, especially for elision, homographs or compound forms.
export function clozeFor(c:Flashcard,english=false):{prompt:string,answer:string,hint:string}|null{
 const code=drillCode(c);
 if(!code)return null;
 if(authoredLesson(c)?.kind){
  const [prompt,hint]=c.front.split(' · ');
  return {prompt,answer:answerParts(c.back).meaning,hint};
 }
 if(drillNotes[code]){
  const subject=c.front.match(/^(\p{L}+) ___/u)?.[1];
  const answer=subject&&c.back.startsWith(subject+' ')?c.back.slice(subject.length+1):c.back;
  return {prompt:c.front.includes('___')?c.front:c.front+'  ___',answer,hint:c.deck};
 }
 const a=article(c);
 if(!a)return null;
 const kind=/^(un|une)$/.test(a[1])?(english?'Indefinite article':'Неопределённый артикль'):(english?'Definite article':'Определённый артикль');
 return {prompt:'___ '+a[2],answer:a[1],hint:kind+' · '+c.back};
}
