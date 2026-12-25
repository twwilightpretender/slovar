import { elision } from './elision.ts';

export type LefffRow = [id: string, paradigm: string, voice: string, features: string];
export const lefffSource = 'https://gitlab.inria.fr/almanach/alexina/lefff/-/package_files/2569/download';
export const lefffPOS: Readonly<Record<string, string>> = {Verbe:'v', 'Nom commun':'nc', 'Adjectif qualificatif':'adj'};
export const corpusPOS: Readonly<Record<string,string>> = {
  Verbe:'VERB', 'Nom commun':'NOUN', 'Adjectif qualificatif':'ADJ', Adverbe:'ADV',
};

export function predicate([id, , voice, raw]: LefffRow) {
  const expression = raw.match(/^\[pred="([^"]+)"/)?.[1] || '';
  const head = expression.split('<', 1)[0].split('___', 1)[0];
  const argumentText = expression.match(/<([^>]*)>/)?.[1] || '';
  const slots = argumentText.split(',').flatMap(slot => {
    const match = slot.match(/^([^:]+):(.+)$/);
    if (!match) return [];
    return [{ role:match[1], forms:match[2].replace(/^\((.*)\)$/, '$1').split('|') }];
  });
  const flags = new Set((raw.slice(expression ? raw.indexOf('"', 7) + 1 : 0).match(/@[\p{L}\w-]+/gu) || []));
  const lightVerb = raw.match(/(?:,|\[)lightverb=([^,\]]+)/)?.[1]?.replaceAll('_', ' ');
  const impersonal = flags.has('@impers') || voice.includes('impersonnel');
  const pronominal = flags.has('@pron') || /^(?:se |s['’])/.test(head);
  const middle = /^%se_moyen/.test(voice) && /\>se$/.test(expression);
  return {id, head, slots, flags, lightVerb, impersonal, pronominal, middle};
}

export function nominalObject(row: ReturnType<typeof predicate>) {
  return row.slots.some(({role, forms}) => role === 'Obj' && forms.some(form => /^(?:sn|cla)(?:__\w+)?$/.test(form)));
}

const roles: Readonly<Record<string,string>> = {
  Suj:'подлежащее', Obj:'прямое дополнение', Objà:'косвенное дополнение',
  Objde:'косвенное дополнение', Obl:'предложная или обстоятельственная позиция',
  Obl2:'вторая предложная или обстоятельственная позиция',
  Loc:'место или направление', Dloc:'исходная точка', Att:'предикатив',
};
const types: Readonly<Record<string,string>> = {
  sn:'именная группа', sinf:'инфинитив', scompl:'придаточное',
  qcompl:'косвенный вопрос', sa:'группа прилагательного',
  cln:'местоимение-подлежащее', cla:'винительный клитик', cld:'дательный клитик',
  cll:'местный клитик', seréc:'взаимное se', seréfl:'возвратное se',
  en:'en', y:'y', tps:'время', loc:'место',
};
// The short patterns are pedagogical templates, not attested sentences or
// semantic restrictions. All source flags remain in the technical details.
export function practicalSlot(slot: ReturnType<typeof predicate>['slots'][number], head: string, verbal: boolean, initialH?: boolean) {
  const roleNames: Record<string,string> = {
    Obj:'Прямое дополнение', Objà:'Дополнение с предлогом или местоимением',
    Objde:'Дополнение с предлогом или местоимением', Obl:'Дополнительная конструкция',
    Obl2:'Дополнительная конструкция', Loc:'Место или направление',
    Dloc:'Откуда', Att:'Характеристика или состояние',
  };
  const noun='quelqu’un / quelque chose';
  const after = (suffix:string) => head+' '+suffix;
  // Lefff can already include se in the lemma. It precedes le/la/les, y
  // and en. The object pronoun still elides against the following verb.
  const stem = verbal ? head.replace(/^(?:se +|s['’])(?=\p{L})/iu,'') : head;
  const pronominal = stem !== head;
  const elide = pronominal ? /^s['’]/i.test(head) : elision(stem,stem,initialH);
  const uncertain = !verbal || elide===undefined;
  const object = uncertain ? 'le / la / l’ / les' :
    elide ? 'l’'+stem+' / les '+stem : 'le / la / les '+stem;
  const withSe = elide ? 'se l’'+stem+' / se les '+stem : 'se le / se la / se les '+stem;
  const reflexive = pronominal ? head.replace(/^s'/u,'s’') :
    uncertain ? 'se / s’ · '+stem : (elide?'s’':'se ')+stem;
  const adverb = (prefix:'y'|'en') => verbal ?
    (pronominal?'s’':'')+prefix+' '+stem : prefix;
  const forms: Record<string,[string,string]> = {
    sn:[after(noun),'существительное или группа слов с существительным'],
    sinf:[after('+ infinitif'),'другой глагол в инфинитиве'],
    scompl:[after('+ proposition'),'придаточное предложение'],
    qcompl:[after('+ question indirecte'),'косвенный вопрос'],
    sa:[after('+ adjectif'),'прилагательное или группа прилагательного'],
    cla:[pronominal ? withSe : object,'прямое дополнение заменяется местоимением (le, la, l’, les)'],
    cld:[verbal&&!pronominal?'lui / leur '+head:'lui / leur','косвенное дополнение заменяется местоимением (lui, leur)'],
    cll:[adverb('y'),'местоимение со значением места'],
    clg:[adverb('en'),'местоименная замена дополнения'],
    en:[adverb('en'),'дополнение заменяется местоимением en'],
    y:[adverb('y'),'дополнение или место заменяется местоимением y'],
    seréc:[reflexive,'взаимное действие: друг друга'],
    seréfl:[reflexive,'возвратное действие: себя'],
    serefl:[reflexive,'возвратное действие: себя'],
    loc:[after('+ lieu'),'место или направление'],
    tps:[after('+ temps'),'указание времени'],
  };
  const choices = slot.forms.flatMap(code => {
    const form=code.split('__',1)[0].replace(/^\(|\)$/g,'');
    if (Object.hasOwn(forms,form)) return [forms[form]];
    const match=form.match(/^(.+)-(sn|sinf|scompl|qcompl|sa)$/);
    if (!match) return [];
    const prep=match[1].replaceAll('_',' ');
    if (prep==='loc') return [[after('+ lieu'),'место или направление']];
    if (prep==='tps') return [[after('+ temps'),'указание времени']];
    const suffix: Record<string,[string,string]> = {
      sn:[noun,'существительное после предлога'],
      sinf:['+ infinitif','инфинитив после предлога'],
      scompl:['+ proposition','придаточное предложение'],
      qcompl:['+ question indirecte','косвенный вопрос'],
      sa:['+ adjectif','прилагательное'],
    };
    const [pattern,explanation]=suffix[match[2]];
    return [[after(prep+(prep.endsWith("'")?'':' ')+pattern),explanation]];
  });
  return {role:roleNames[slot.role] || 'Дополнительная конструкция', choices:[...new Map(choices.map(choice=>[choice[0],choice])).values()]};
}

export function describeSlot({role, forms}: ReturnType<typeof predicate>['slots'][number]) {
  return {
    role:roles[role] || role,
    choices:forms.map(code => {
      const [form, flag] = code.split('__', 2);
      const match = form.match(/^(.+)-(sn|sinf|scompl|qcompl|sa)$/);
      const label = match ? match[1].replaceAll('_', ' ')+' + '+types[match[2]] : types[form] || form;
      return label + (flag ? ' ['+flag+']' : '');
    }),
  };
}
