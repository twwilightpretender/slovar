// Broad phonemic mapping of North American ARPAbet. Source transcription
// remains visible, including stress; IPA is not a narrow pronunciation.
const map:Record<string,string>={AA:'ɑ',AE:'æ',AH:'ʌ',AO:'ɔ',AW:'aʊ',AY:'aɪ',EH:'ɛ',ER:'ɝ',EY:'eɪ',IH:'ɪ',IY:'i',OW:'oʊ',OY:'ɔɪ',UH:'ʊ',UW:'u',B:'b',CH:'tʃ',D:'d',DH:'ð',F:'f',G:'ɡ',HH:'h',JH:'dʒ',K:'k',L:'l',M:'m',N:'n',NG:'ŋ',P:'p',R:'ɹ',S:'s',SH:'ʃ',T:'t',TH:'θ',V:'v',W:'w',Y:'j',Z:'z',ZH:'ʒ'};
export function cmuIPA(source:string){
 const phones=source.split(/\s+/).filter(Boolean);
 const result=phones.map(p=>{
  const base=p.replace(/[012]$/,'');
  if(p==='AH0')return 'ə';
  if(p==='ER0')return 'ɚ';
  return map[base];
 });
 if(result.some(x=>x===undefined))return undefined;
 // CMUdict marks vowel stress, but does not syllabify. Do not invent onset
 // boundaries or place IPA stress on the wrong syllable; show stress pattern separately.
 return '/'+result.join('')+'/';
}
export const cmuStress=(source:string)=>source.split(/\s+/).map(p=>p.match(/[012]$/)?.[0]).filter(Boolean).join(' · ');
