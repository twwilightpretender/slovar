// Selected Attic teaching paradigms. No assertion of textual attestation.
// Rows have fixed slots 1/2/3 sg, 1/2/3 pl. No extension to unknown stems.
type Form={form:string;tags:string};
export function attic(){
 const groups=new Map<string,{lemma:string;pos:string;forms:Form[];supplement:true}>();
 function add(lemma:string,tags:string,form:string,pos='V'){
  const key=lemma+'|'+pos;
  if(!groups.has(key))groups.set(key,{lemma,pos,forms:[],supplement:true});
  for(const w of form.split('/'))groups.get(key)!.forms.push({form:w,tags});
 }
 function row(lemma:string,tags:string,pattern:string,stem=''){
  pattern.split(' ').forEach((value,i)=>{
   if(value==='-')return;
   const cell=tags+';'+(1+i%3)+';'+(i<3?'SG':'PL');
   for(const v of value.split('/')){
    const form=stem+v;
    add(lemma,cell,form);
    if((i===5&&form.endsWith('σι'))||(i===2&&form.endsWith('ε')))add(lemma,cell,form+'ν');
   }
  });
 }
 // Present contraction. Single-vowel stems such as πλέω and exceptional ζάω
 // are excluded from the productive rows.
 const groupsByVowel=[
  ['έ','ποι νο φιλ ζητ θεωρ ἀδικ ἀκολουθ ἀγνο ἀσθεν ἀρκ δοκ ἐπιθυμ κρατ λαλ μαρτυρ μισ οἰκ ὁμολογ πολεμ σκοπ τελ τηρ ὠφελ κιν κατηγορ',
   'ῶ εῖς εῖ οῦμεν εῖτε οῦσι','οῦμαι ῇ/εῖ εῖται ούμεθα εῖσθε οῦνται','ῶ ῇς ῇ ῶμεν ῆτε ῶσι','εῖν','εῖσθαι','οίην οίης οίη οῖμεν οῖτε οῖεν'],
  ['ά','τιμ ἀγαπ ὁρ ἐρωτ ἐ νικ πειρ δρ γενν ἀπαντ γελ τολμ βο ἀπατ κυβερν μελετ',
   'ῶ ᾷς ᾷ ῶμεν ᾶτε ῶσι','ῶμαι ᾷ ᾶται ώμεθα ᾶσθε ῶνται','ῶ ᾷς ᾷ ῶμεν ᾶτε ῶσι','ᾶν','ᾶσθαι','ῴην ῴης ῴη ῷμεν ῷτε ῷεν'],
  ['ό','δηλ δουλ δικαι πληρ φανερ ὀρθ ἀξι ἐλευθερ τελει',
   'ῶ οῖς οῖ οῦμεν οῦτε οῦσι','οῦμαι οῖ οῦται ούμεθα οῦσθε οῦνται','ῶ ῷς ῷ ῶμεν ῶτε ῶσι','οῦν','οῦσθαι','οίην οίης οίη οῖμεν οῖτε οῖεν'],
 ];
 for(const [vowel,stems,active,mp,sub,inf,infMP,opt] of groupsByVowel){
  for(const stem of stems.split(' ')){
   const lemma=stem+vowel+'ω';
   row(lemma,'IND;ACT;PRS',active,stem);
   row(lemma,'IND;MP;PRS',mp,stem);
   row(lemma,'SBJV;ACT;PRS',sub,stem);
   row(lemma,'OPT;ACT;PRS',opt,stem);
   add(lemma,'NFIN;ACT;PRS',stem+inf);
   add(lemma,'NFIN;MP;PRS',stem+infMP);
  }
 }
 for(const [lemma,stem] of [
  ['ποιέω','ποιήσ'],['ζητέω','ζητήσ'],['φιλέω','φιλήσ'],['τιμάω','τιμήσ'],
  ['νικάω','νικήσ'],['δηλόω','δηλώσ'],['θεωρέω','θεωρήσ'],['ἀγαπάω','ἀγαπήσ'],
  ['ὁμολογέω','ὁμολογήσ'],['διδάσκω','διδάξ'],['γράφω','γράψ'],
 ]){
  row(lemma,'IND;ACT;FUT','ω εις ει ομεν ετε ουσι',stem);
  row(lemma,'SBJV;ACT;AOR','ω ῃς ῃ ωμεν ητε ωσι',stem);
  add(lemma,'NFIN;ACT;FUT',stem+'ειν');
  // First aorist active. Accent moves with a long ultima. Feminine
  // genitive plural has the first-declension circumflex.
  const bare=stem.normalize('NFD').replace(/\u0301/g,'').normalize('NFC');
  for(const [gender,suffixes] of [
   ['MASC','ας αντος αντι αντα αντες άντων ασι/ασιν αντας'],
   ['FEM','ασα άσης άσῃ ασαν ασαι ασῶν άσαις άσας'],
   ['NEUT','αν αντος αντι αν αντα άντων ασι/ασιν αντα'],
  ])suffixes.split(' ').forEach((value,i)=>{
   for(const suffix of value.split('/')){
    const form=(/[άῶ]/.test(suffix)?bare:stem)+suffix;
    add(lemma,'AOR;ACT;'+gender+';'+['NOM','GEN','DAT','ACC'][i%4]+';'+(i<4?'SG':'PL'),form,'V.PTCP');
   }
  });
 }
 for(const [lemma,stem] of [
  ['πράττω','πράττ'],['πράσσω','πράσσ'],['γιγνώσκω','γιγνώσκ'],['γνωρίζω','γνωρίζ'],
  ['νομίζω','νομίζ'],['κελεύω','κελεύ'],['μένω','μέν'],['περιμένω','περιμέν'],
  ['ὀρέγω','ὀρέγ'],['τρέχω','τρέχ'],['μανθάνω','μανθάν'],['τυγχάνω','τυγχάν'],
  ['γράφω','γράφ'],['πιστεύω','πιστεύ'],['βλέπω','βλέπ'],['λέγω','λέγ'],['ἔχω','ἔχ'],
  ['σῴζω','σῴζ'],['καταβαίνω','καταβαίν'],['μνημονεύω','μνημονεύ'],['ἐθέλω','ἐθέλ'],
  ['θαυμάζω','θαυμάζ'],['ἀκούω','ἀκού'],['πέμπω','πέμπ'],['ἐλπίζω','ἐλπίζ'],
  ['βλάπτω','βλάπτ'],['ἄγω','ἄγ'],['φέρω','φέρ'],
 ]){
  row(lemma,'IND;ACT;PRS','ω εις ει ομεν ετε ουσι',stem);
  row(lemma,'SBJV;ACT;PRS','ω ῃς ῃ ωμεν ητε ωσι',stem);
  row(lemma,'OPT;ACT;PRS','οιμι οις οι οιμεν οιτε οιεν',stem);
  row(lemma,'IMP;ACT;PRS','- ε - - ετε -',stem);
  add(lemma,'NFIN;ACT;PRS',stem+'ειν');
 }
 for(const [lemma,stem] of [['ὀρέγω','ὀρέγ'],['δέχομαι','δέχ'],['γίγνομαι','γίγν'],['ἐγγίγνομαι','ἐγγίγν'],['ἔρχομαι','ἔρχ'],['βούλομαι','βούλ'],['προσεύχομαι','προσεύχ'],['εὔχομαι','εὔχ']]){
  const voice=lemma==='ὀρέγω'?'MP':'MID';
  const base=stem.normalize('NFD').replace(/\u0301/g,'').normalize('NFC');
  row(lemma,'IND;'+voice+';PRS','ομαι ῃ εται - εσθε ονται',stem);
  add(lemma,'IND;'+voice+';PRS;1;PL',base+'όμεθα');
  add(lemma,'NFIN;'+voice+';PRS',stem+'εσθαι');
 }
 for(const [lemma,pattern] of [
  ['δίδωμι','δίδωμι δίδως δίδωσι/δίδωσιν δίδομεν δίδοτε διδόασι'],
  ['τίθημι','τίθημι τίθης τίθησι/τίθησιν τίθεμεν τίθετε τιθέασι'],
  ['ἵστημι','ἵστημι ἵστης ἵστησι/ἵστησιν ἵσταμεν ἵστατε ἱστᾶσι'],
  ['φημί','φημί φῄς φησί/φησίν φαμέν φατέ φασί/φασίν'],
  ['εἶμι','εἶμι εἶ εἶσι/εἶσιν ἴμεν ἴτε ἴασι'],
 ])row(lemma,'IND;ACT;PRS',pattern);
 row('εἰμί','IND;ACT;IMPF','ἦ/ἦν ἦσθα ἦν ἦμεν ἦτε ἦσαν');
 row('εἰμί','IND;MID;FUT','ἔσομαι ἔσῃ ἔσται ἐσόμεθα ἔσεσθε ἔσονται');
 row('εἰμί','OPT;ACT;PRS','εἴην εἴης εἴη εἶμεν εἶτε εἶεν');
 row('εἰμί','SBJV;ACT;PRS','ὦ ᾖς ᾖ ὦμεν ἦτε ὦσι');
 row('φημί','IND;ACT;IMPF','ἔφην ἔφησθα ἔφη ἔφαμεν ἔφατε ἔφασαν');
 row('οἶδα','IND;ACT;PRF','οἶδα οἶσθα οἶδε ἴσμεν ἴστε ἴσασι');
 row('δύναμαι','IND;MID;PRS','δύναμαι δύνασαι δύναται δυνάμεθα δύνασθε δύνανται');
 row('ἔρχομαι','IND;ACT;AOR','ἦλθον ἦλθες ἦλθε ἤλθομεν ἤλθετε ἦλθον');
 row('ὁράω','IND;ACT;AOR','εἶδον εἶδες εἶδε εἴδομεν εἴδετε εἶδον');
 row('τρέχω','IND;ACT;AOR','ἔδραμον ἔδραμες ἔδραμε ἐδράμομεν ἐδράμετε ἔδραμον');
 for(const [lemma,inf] of [['δίδωμι','διδόναι'],['τίθημι','τιθέναι'],['ἵστημι','ἱστάναι'],['φημί','φάναι'],['εἶμι','ἰέναι']])add(lemma,'NFIN;ACT;PRS',inf);
 add('οἶδα','NFIN;ACT;PRF','εἰδέναι');
 add('δύναμαι','NFIN;MID;PRS','δύνασθαι');
 add('εἰμί','NFIN;MID;FUT','ἔσεσθαι');
 // Second aorist participles. Keep singular and plural, no speculative dual.
 for(const [lemma,stem] of [['τρέχω','δραμ'],['λαμβάνω','λαβ'],['ὁράω','ἰδ'],['ἔρχομαι','ἐλθ'],['βάλλω','βαλ'],['λείπω','λιπ'],['φεύγω','φυγ'],['μανθάνω','μαθ'],['λέγω','εἰπ'],['τυγχάνω','τυχ']]){
  add(lemma,'NFIN;ACT;AOR',stem+'εῖν');
  for(const [gender,suffixes] of [
   ['MASC','ών όντος όντι όντα όντες όντων οῦσι/οῦσιν όντας'],
   ['FEM','οῦσα ούσης ούσῃ οῦσαν οῦσαι ουσῶν ούσαις ούσας'],
   ['NEUT','όν όντος όντι όν όντα όντων οῦσι/οῦσιν όντα'],
  ])suffixes.split(' ').forEach((v,i)=>{
   for(const suffix of v.split('/'))add(lemma,'AOR;ACT;'+gender+';'+['NOM','GEN','DAT','ACC'][i%4]+';'+(i<4?'SG':'PL'),stem+suffix,'V.PTCP');
  });
 }
 // Future and sigmatic aorist middle participles, not passive aorists.
 for(const [lemma,stem] of [['προσεύχομαι','προσευξ'],['εὔχομαι','εὐξ'],['δέχομαι','δεξ'],['βουλεύω','βουλευσ']]){
  for(const [tense,x,y] of [['AOR','ά','α'],['FUT','ό','ο']]){
   for(const [gender,suffixes] of [
    ['MASC','Xμενος Yμένου Yμένῳ Xμενον Xμενοι Yμένων Yμένοις Yμένους'],
    ['FEM','Yμένη Yμένης Yμένῃ Yμένην Xμεναι Yμένων Yμέναις Yμένας'],
    ['NEUT','Xμενον Yμένου Yμένῳ Xμενον Xμενα Yμένων Yμένοις Xμενα'],
   ])suffixes.split(' ').forEach((v,i)=>add(lemma,tense+';MID;'+gender+';'+['NOM','GEN','DAT','ACC'][i%4]+';'+(i<4?'SG':'PL'),stem+v.replace('X',x).replace('Y',y),'V.PTCP'));
  }
 }
 return Array.from(groups.values());
}
