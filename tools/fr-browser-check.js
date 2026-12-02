// Run in a new browser profile on the built application; returns timings in ms.
async function checkFrench() {
  const result = document.querySelector('.fr-result');
  const dialog = document.querySelector('#fr-panel');
  const submit = word => {
    dialog.querySelector('input').value = word;
    dialog.querySelector('form').requestSubmit();
  };
  async function wait(predicate) {
    for (let i = 0; i < 2400; i++) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw Error('Timeout: ' + result.textContent.slice(0, 160));
  }
  document.querySelector('#fr-open').click();
  submit('résolvions');
  await wait(() => result.querySelector('button'));
  const start = performance.now();
  result.querySelector('button').click();
  await wait(() => result.querySelector('.fr-grid'));
  const installMs = performance.now()-start;
  if (result.querySelectorAll('.fr-match').length !== 2) throw Error('Lost ambiguity');
  const timings = [];
  for (const [word, lemma] of [['suis','suivre'],['fûmes','être'],['eussent','avoir'],['acquérraient','acquérir'],['anciennes','ancien'],['s’avéra','s’avérer'],['vient-il','venir']]) {
    const t = performance.now();
    result.replaceChildren();
    submit(word);
    await wait(() => [...result.querySelectorAll('h3')].some(h => h.textContent === lemma));
    timings.push(performance.now()-t);
  }
  submit('falloir');
  await wait(() => result.querySelector('h3')?.textContent==='falloir' && result.querySelector('details'));
  if([...result.querySelectorAll('td:first-child')].some(cell=>cell.textContent==='je'))throw Error('Invented defective form');
  submit('se parler');
  await wait(() => result.querySelector('h3')?.textContent==='parler' && [...result.querySelectorAll('summary')].some(s=>s.textContent.includes('indirect')));
  const reciprocal=[...result.querySelectorAll('summary')].find(s=>s.textContent.includes('indirect')).parentElement;
  reciprocal.open=true;
  await wait(()=>reciprocal.textContent.includes('se sont parlé'));
  if(reciprocal.textContent.includes('se sont parlées')) throw Error('Agreement with indirect object');
  submit('résolvions');
  await wait(() => result.querySelector('h3')?.textContent === 'résoudre' && result.querySelector('details'));
  const table = result.querySelector('details');
  table.open = true;
  const compound = table.querySelector('details');
  compound.open = true;
  await wait(() => compound.textContent.includes('résolu'));
  if (!compound.textContent.includes('Conditionnel · passé deuxième forme')) throw Error('Missing tense');
  compound.open = false;
  return {installMs, timings};
}
