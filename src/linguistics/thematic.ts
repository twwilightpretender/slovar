// Selected school paradigms, not corpus attestations. Each stem has its own accent.
// Only uncontracted verbs with a syllabic augment. No productive guessing at runtime.
// Present, short augmented form, sigmatic stem, short augmented sigmatic,
// augmented passive aorist. Omit a stem if the pattern does not apply.
const stems=[
 ['λύ','ἔλυ','λύσ','ἔλυσ','ἐλύθη'],['παιδεύ','ἐπαίδευ','παιδεύσ','ἐπαίδευσ','ἐπαιδεύθη'],
 ['βουλεύ','ἐβούλευ','βουλεύσ','ἐβούλευσ','ἐβουλεύθη'],['γράφ','ἔγραφ','γράψ','ἔγραψ','ἐγράφη'],
 ['πέμπ','ἔπεμπ','πέμψ','ἔπεμψ','ἐπέμφθη'],['παύ','ἔπαυ','παύσ','ἔπαυσ','ἐπαύσθη'],
 ['φυλάττ','ἐφύλαττ','φυλάξ','ἐφύλαξ','ἐφυλάχθη'],['διδάσκ','ἐδίδασκ','διδάξ','ἐδίδαξ','ἐδιδάχθη'],
 ['λαμβάν','ἐλάμβαν'],['λείπ','ἔλειπ'],['φέρ','ἔφερ'],['βάλλ','ἔβαλλ'],['κρίν','ἔκριν'],['τρέπ','ἔτρεπ'],
 ['πείθ','ἔπειθ','πείσ','ἔπεισ','ἐπείσθη'],
] as const;
const bare=(x:string)=>x.normalize('NFD').replace(/\u0301/g,'').normalize('NFC');
export function thematic(){
 return stems.map(([present,imperfect,future,aorist,passive])=>{
  const forms:{form:string;tags:string}[]=[];
  // + retains the accent of the stem, ~ selects the short past stem, * stresses the ending.
  function row(stem:string,tags:string,pattern:string,short=stem){
   pattern.split(' ').forEach((slot,i)=>{
    const form=(slot[0]==='+'?stem:slot[0]==='~'?short:bare(stem))+slot.slice(1);
    const reading={form,tags:tags+(tags.startsWith('NFIN')?'':';'+(i%3+1)+';'+(i<3?'SG':'PL'))};
    forms.push(reading);
    if((i===5&&form.endsWith('σι'))||(i===2&&form.endsWith('ε')))forms.push({...reading,form:form+'ν'});
   });
  }
  row(present,'IND;ACT;PRS','+ω +εις +ει +ομεν +ετε +ουσι');
  row(present,'IND;MP;PRS','+ομαι +ῃ +εται *όμεθα +εσθε +ονται');
  row(present,'SBJV;ACT;PRS','+ω +ῃς +ῃ +ωμεν +ητε +ωσι');
  row(present,'OPT;ACT;PRS','+οιμι +οις +οι +οιμεν +οιτε +οιεν');
  row(present,'NFIN;ACT;PRS','+ειν');
  row(present,'NFIN;MP;PRS','+εσθαι');
  row('ἐ'+present,'IND;ACT;IMPF','~ον ~ες ~ε +ομεν +ετε ~ον',imperfect);
  if(future){
   row(future,'IND;ACT;FUT','+ω +εις +ει +ομεν +ετε +ουσι');
   row(future,'NFIN;ACT;FUT','+ειν');
   row(future,'SBJV;ACT;AOR','+ω +ῃς +ῃ +ωμεν +ητε +ωσι');
   row('ἐ'+future,'IND;ACT;AOR','~α ~ας ~ε +αμεν +ατε ~αν',aorist);
  }
  if(passive)row(passive,'IND;PASS;AOR','+ν +ς + +μεν +τε +σαν');
  return {lemma:present+'ω',pos:'V',forms,supplement:true};
 });
}
