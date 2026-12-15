import type {ClassicalAnalysis} from './classics';

// Two sources may report the same reading with tags in different orders.
// Keep spelling alternatives below exact matches in the panel.
export function classicalStatus(analyses:ClassicalAnalysis[]){
 if(!analyses.length)return 'missing';
 const exact=analyses.some(a=>a.matches.length&&!a.approximate);
 const readings=new Set<string>();
 for(const a of analyses){
  if(exact&&a.approximate)continue;
  for(const match of a.matches){
   const features=match.tags.replace('PST;PFV','PRF').replace('PST;IPFV','IMPF').split(';').sort();
   readings.add([a.lemma.normalize('NFC').toLowerCase(),a.pos,...features].join('|'));
   if(readings.size>1)return 'multiple';
  }
 }
 return readings.size?'single':'lemma';
}
