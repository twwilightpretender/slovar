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
