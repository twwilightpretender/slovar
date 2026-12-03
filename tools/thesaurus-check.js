import assert from 'node:assert/strict';

export async function checkLocalThesauri({evaluate, query, click, enter, lookup, run}) {
  await evaluate(()=>{if(!document.querySelector('#fr-panel').hidden)document.querySelector('.fr-close').click();});
  async function setRole(role) {
    await evaluate(()=>document.querySelector('#settingsbtn').click());
    await query('document.querySelector("#settings").open');
    await evaluate(role=>{
      document.querySelector('.source-role-settings').open=true;
      const select=document.querySelector('#source-roles select');
      if(!select)throw Error('Missing source role');
      select.value=role;
      select.dispatchEvent(new Event('change'));
    },role);
    await query('document.querySelector("#source-role-status").textContent.includes("сохранено")');
    await evaluate(()=>document.querySelector('#setclose').click());
    await query('!document.querySelector("#settings").open');
  }
  await setRole('thesaurus');
  assert.match(await run('localStorage.getItem("source-roles-v1")'),/thesaurus/);
  await evaluate(()=>document.querySelector('#fr-open').click());
  await lookup('résoudre','résoudre');
  await click('.fr-sections [data-section=synonyms]');
  await query('document.querySelector(".fr-local-thesauri details")');
  assert.match(await run('document.querySelector(".fr-local-thesauri .fr-local-article").textContent'),/article resoudre/);
  await evaluate(()=>document.querySelector('.fr-close').click());
  await setRole('both');
  await enter('#q','résoudre');
  await query('document.querySelector("#out .card .body")?.shadowRoot?.textContent.includes("article resoudre")');
  await setRole('dictionary');
  assert.doesNotMatch(await run('localStorage.getItem("source-roles-v1")'),/both|thesaurus/);
  console.log('Local thesaurus roles: persisted routing, original article, both modes OK');
}
