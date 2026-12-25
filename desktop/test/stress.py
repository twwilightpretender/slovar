"""xvfb-run -a python3 -u desktop/test/stress.py

88 generated sources in disposable folders, no private dictionary data.
The large StarDict is sparse. This tests wide offsets, not full-disk throughput.
"""
import gzip
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import time
import wave

from playwright.sync_api import sync_playwright

# smoke.py accepts a folder argument. Replace it with generated data below.
if len(sys.argv)==1:
    sys.argv.append(str(Path.cwd()))
import smoke

COUNT=88
OFFSET=2**32+32768
MEDIA_HEAD='mediasample'


def stardict(base,rows,big):
    index=bytearray()
    with base.with_suffix('.dict').open('wb') as data:
        for i,(word,body) in enumerate(rows):
            if big and i==len(rows)-1:
                data.seek(OFFSET)
            encoded=body.encode()
            index.extend(word.encode()+b'\0'+struct.pack('>QI',data.tell(),len(encoded)))
            data.write(encoded)
    base.with_suffix('.idx').write_bytes(index)
    base.with_suffix('.ifo').write_text(
        "StarDict's dict ifo file\nversion=3.0.0\n"
        f"bookname={base.stem}\nwordcount={len(rows)}\nidxfilesize={len(index)}\n"
        "idxoffsetbits=64\nsametypesequence=h\n",encoding='utf8')
    if big:
        info=base.with_suffix('.dict').stat()
        assert info.st_size>OFFSET
        print(f'StarDict logical size {info.st_size} B, allocated {info.st_blocks*512} B')


def fixtures(root):
    root.mkdir()
    audio=root.parent/'silence.wav'
    with wave.open(str(audio),'wb') as wav:
        wav.setparams((1,2,8000,800,'NONE','not compressed'))
        wav.writeframes(bytes(1600))
    mdx=[]
    for n in range(COUNT):
        folder=root/f'Отдел {n:02} · été'
        folder.mkdir()
        base=folder/f'Volume {n:02}'
        rows=[('anchor',f'Источник {n:02}')]
        rows.extend((f'index{j:04}',f'entry {n} · {j}') for j in range(500))
        rows.append(('zebraend',f'Конец {n:02}'))
        if n%5==0:
            stardict(base,rows,n==0)
        elif n%5 in (1,2):
            content=f'#NAME "{base.stem}"\n#INDEX_LANGUAGE "English"\n'
            content+=''.join(f'{key}\n\t[m1]{body}[/m]\n' for key,body in rows)
            if n%5==1:
                base.with_suffix('.dsl').write_bytes(content.encode('utf16'))
            else:
                base.with_suffix('.dsl.dz').write_bytes(gzip.compress(content.encode('utf-8-sig')))
        elif n%5==3:
            content=f'### Glossary title: {base.stem}\n### Glossary section:\n'
            content+=''.join(f'{key}\n{body}\n\n' for key,body in rows)
            base.with_suffix('.gls').write_text(content,encoding='utf8')
        else:
            if not mdx:
                rows.append((MEDIA_HEAD,
                    '<style>@font-face{font-family:PlatinumStress;src:url(local.woff2)}'
                    '.stress-text{font-family:PlatinumStress}</style>'
                    '<p class="stress-text">sample</p><img src="local.png" alt="test">'
                    '<a href="sound://local.wav">Play sample</a>'))
            mdx.append([str(base),sorted(rows)])
    font=next((smoke.desktop/'dist/assets').glob('SourceSerif*.woff2'))
    program="""
import {readFileSync as read, writeFileSync as write} from 'node:fs';
import {mdxFixture} from './tools/mdx-fixture.js';
const {mdx,audio,font,image}=JSON.parse(read(0,'utf8'));
for(const [base,rows] of mdx)write(base+'.mdx',mdxFixture(rows,{title:base.split('/').pop()}).bytes);
const media=[['/local.png',read(image)],['/local.wav',read(audio)],['/local.woff2',read(font)]];
write(mdx[0][0]+'.mdd',mdxFixture(media,{mdd:true}).bytes);
"""
    subprocess.run(['node','--input-type=module','-e',program],cwd=smoke.desktop.parent,
                   input=json.dumps(dict(mdx=mdx,audio=str(audio),font=str(font),
                   image=str(smoke.desktop/'dist/app-icon-192.png'))),text=True,check=True)


def check_articles(page,head,marker):
    start=time.monotonic()
    page.evaluate('head=>__dbg.show(head)',head)
    articles=page.evaluate("""[...document.querySelectorAll('#out .card .body')].map(
        host=>host.shadowRoot.querySelector('.entry').textContent.trim())""")
    expected={f'{marker} {i:02}' for i in range(COUNT)}
    assert len(articles)==COUNT and set(articles)==expected,(len(articles),sorted(expected-set(articles))[:6],articles[:3])
    print(f'{head} · {COUNT} exact rendered articles in {time.monotonic()-start:.2f} s')


def check_media(page):
    page.evaluate('head=>__dbg.show(head)',MEDIA_HEAD)
    image=page.locator('#out .entry img[data-res]')
    image.wait_for()
    assert image.evaluate('node=>node.naturalWidth')==192
    assert page.evaluate("""async()=>{
        const fonts=await document.fonts.load('16px PlatinumStress');
        return fonts.some(f=>f.status==='loaded'&&f.family==='PlatinumStress');
    }""")
    # Keep audio silent but exercise rendering, resource lookup and actual playback.
    page.evaluate("""()=>{
        const original=HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play=function(){
            this.muted=true;
            this.addEventListener('ended',()=>window.didPlay=this.duration);
            return original.apply(this,arguments);
        };
    }""")
    page.click('#out [data-snd="local.wav"]')
    smoke.wait(page,'Math.abs(window.didPlay-.1)<.01')
    print('MDX with MDD · decoded PNG, loaded embedded WOFF2 and played a 100 ms silent WAV')


def exercise(pw,profile,cached):
    with smoke.launch(pw,profile) as (page,_,_process):
        start=time.monotonic()
        if not cached:
            page.click('#desktop-folder')
        smoke.wait(page,'__dbg.state.ready && __dbg.state.status.length===88',timeout=90000)
        statuses=page.evaluate('__dbg.state.status')
        assert all(s['s']=='ready' for s in statuses),[s for s in statuses if s['s']!='ready'][:5]
        assert sum(s['count'] for s in statuses)==COUNT*502+1
        hits=sum(bool(s['fromCache']) for s in statuses)
        print(f'88 sources ready in {time.monotonic()-start:.2f} s, {hits} cached')
        if cached:
            assert hits==COUNT
            # Finish restoring the previous search before issuing a new one.
            page.wait_for_timeout(600)
            page.evaluate("document.querySelector('#pd-launcher[open] [data-pd-action=search]')?.click()")
        check_articles(page,'anchor','Источник')
        check_articles(page,'zebraend','Конец')
        check_media(page)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as name, sync_playwright() as pw:
        smoke.folder=Path(name)/'Synthetic'
        profile=Path(name)/'profile'
        profile.mkdir()
        fixtures(smoke.folder)
        exercise(pw,profile,False)
        exercise(pw,profile,True)
