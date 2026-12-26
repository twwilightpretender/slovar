"""Install a complete signed renderer in a disposable copy using an isolated key."""
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright
from smoke import cmd, desktop, launch, wait
from lesson import first_lesson, reviewed_card

current=json.loads((desktop/'package.json').read_text())['version']
# Stage the final renderer above an RC, or the next patch above a final.
core, _, rc = current.partition('-rc.')
series, patch = core.rsplit('.', 1)
target = core if rc else f'{series}.{int(patch) + 1}'
fixture = """
const fs=require('node:fs');
const {generateKeyPairSync}=require('node:crypto');
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const {bundle}=require('./sign-client.cjs');
const {meta,bytes}=bundle('dist','TEST_VERSION',privateKey);
fs.writeFileSync('runtime/release-key.cjs','module.exports='+
  JSON.stringify(publicKey.export({format:'pem',type:'spki'})));
fs.writeFileSync('manifest.json',meta);
fs.writeFileSync('TEST_VERSION.pdu',bytes);
"""

transport = """
const path=require('node:path');
const fs=require('node:fs');
global.fetch=async (url,options)=>{
  if(options.redirect!=='error'||options.credentials!=='omit')throw Error('Network options');
  const name=path.basename(url);
  if(!['manifest.json','TEST_VERSION.pdu'].includes(name))throw Error('Unexpected request');
  return new Response(fs.readFileSync(path.join(__dirname,'..',name)));
};
require('./boot.cjs');
"""


def run(pw, work):
    app=work/'fixture'
    profile=work/'profile'
    profile.mkdir()
    for folder in ['runtime','test']:
        shutil.copytree(desktop/folder,app/folder)
    for name in ['main.cjs','preload.cjs','package.json','sign-client.cjs']:
        shutil.copy(desktop/name,app)
    (app/'dist').symlink_to(desktop/'dist',target_is_directory=True)
    subprocess.run(['node','-e',fixture.replace('TEST_VERSION',target)],check=True,cwd=app)
    boot=app/'test/feed.cjs'
    boot.write_text(transport.replace('TEST_VERSION',target))
    cmd[1]=str(boot)
    with launch(pw,profile) as (page,_,_process):
        saved=first_lesson(page)
        state=page.evaluate('platinumDesktop.updateCheck()')
        assert state['version']==current and state['pending']==target
        print('Complete signed client staged while old UI remained active')
    with launch(pw,profile) as (page,_,_process):
        page.wait_for_selector('#pd-launcher[open]')
        wait(page, '!!window.platinumDesktop')
        state=page.evaluate('platinumDesktop.updateInfo()')
        assert state['version']==target and state['pending'] is None
        assert reviewed_card(page)==saved
        print('Updated renderer activated and FSRS unchanged')
    update=profile/'Client Updates'/current
    assert json.loads((update/'state.json').read_text())['active']==target
    (update/target/'dist/index.html').write_text('invalid')
    with launch(pw,profile) as (page,_,_process):
        page.wait_for_selector('#pd-launcher[open]')
        assert page.evaluate('platinumDesktop.updateInfo()')['version']==current
        assert reviewed_card(page)==saved
        print('Damaged client rejected at restart. Original app and progress recovered')


if __name__=='__main__':
    with TemporaryDirectory() as work, sync_playwright() as pw:
        run(pw,Path(work))
