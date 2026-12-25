"""Small browser fixture for the actual desktop and walker pixel layers."""
from pathlib import Path
import json
import os
import subprocess
from playwright.sync_api import sync_playwright

ui=Path(__file__).resolve().parents[2]/'src/ui'
def asset(name):
    return (ui/name).read_text(encoding='utf8')

# Keep this test independent of the installed profile and any electron build.
source=subprocess.check_output(
    ['node','--disable-warning=ExperimentalWarning','--input-type=module','-e',
     "import{stripTypeScriptTypes as strip}from'node:module';"
     "import{readFileSync as read}from'node:fs';process.stdout.write(strip(read(0,'utf8')))"],
    input=asset('cat-coat.ts'),text=True)
source=source.replace("import desk from './platinum-desk.svg?raw';","const desk="+json.dumps(asset('platinum-desk.svg'))+";")

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('SLOVAR_BROWSER','/usr/bin/chromium'))
    p=browser.new_page(viewport={'width':1080,'height':942})
    p.set_content('''<style>
      body{margin:0;background:#f8f3e7;color:#372934;padding:33px 40px 30px}
      header{display:flex;align-items:center;justify-content:space-between;border-bottom:3px double #855a49;padding:0 3px 14px}
      h1{font:42px/1.1 Georgia,serif;margin:0}
      small{font:600 16px system-ui;letter-spacing:1.75px;color:#7a4931}
      section,nav{display:grid;grid-template-columns:144px 116px 250px 250px 240px;align-items:center;
              height:125px;border-bottom:1px solid #d6c6b3;justify-items:center}
      nav{height:48px;color:#775343;font:600 15px system-ui;border-bottom:1px solid #bba78d}
      b{font:600 17px system-ui}
      section>b,nav>b:first-child{justify-self:start;margin-left:4px}
      svg{width:100%;display:block}
      .pd-desk{width:232px}
      .pd-coat-icon{width:104px}
      .pd-cat-stage>svg{width:192px}
      .pd-cat-closed,.pd-nape,.pd-belly,.pd-yawn,.pd-alert,.pd-high-five,.pd-reach,.pd-cat-hearts{display:none}
      .pd-cat-stage .pd-alert,.play .pd-alert,.play .pd-high-five{display:inline}
      .pd-cat-stage .pd-cat-sleepy,.play .pd-cat-sleepy{display:none}
    </style>
    <header><h1>Окрасы кота</h1><small>PLATINUM DICT · 0.7</small></header>
    <nav><b>Окрас</b><span>Портрет</span><span>Сон</span><span>Игра</span><span>Прогулка</span></nav>''')
    counts=p.evaluate('''async ([src,walker])=>{
      const mod=await import(URL.createObjectURL(new Blob([src+
         '\\nexport {desk};'],{type:'text/javascript'})));
      const {coats,coatIcon,paintCoat,coatId,desk}=mod;
      const eq=(a,b,what)=>{if(a!==b) throw Error(what+' '+a+' != '+b)};
      const svg='<svg shape-rendering="crispEdges" viewBox="42 22 58 26">';
      const source=document.createElement('template');source.innerHTML=desk;
      const crop=svg+source.content.querySelector('.pd-rest').outerHTML+
        source.content.querySelector('.pd-high-five').outerHTML+'</svg>';
      eq(coatId('__proto__'),'ginger','unknown colour');
      const portraits=new Set();
      for(const [id,ru] of coats){
        eq(coatId(id),id,'registered colour');
        const row=document.createElement('section');
        row.innerHTML='<b>'+ru+'</b><div class="pd-desk">'+crop+'</div>';
        const rest=row.lastElementChild;
        const icon=coatIcon(id);row.insertBefore(icon,rest);
        portraits.add(icon.outerHTML);
        const choose=root=>root.querySelector('.pd-nap > [fill="#ffb24c"]').style.fill;
        const head=root=>root.querySelector('.pd-cat-head');
        paintCoat(rest,id);
        eq(!!choose(rest),id!=='ginger','coat differs from default');
        const first=rest.innerHTML;
        paintCoat(rest,id);
        eq(first,rest.innerHTML,'repeated repaint is stable');
        const play=rest.cloneNode(true);play.classList.add('play');row.append(play);
        const stage=document.createElement('div');stage.className='pd-cat-stage';stage.innerHTML=walker;
        stage.querySelector('.pd-striding-head').append(head(rest).cloneNode(true));
        paintCoat(stage,id);row.append(stage);
        eq(choose(stage),choose(rest),'walking face');
        eq(stage.querySelector('.pd-striding-body > [fill="#ffad47"]').style.fill,choose(rest),'walking back');
        eq(play.querySelector('.pd-high-five [fill="#e87934"]').style.fill,choose(rest),'waving paw');
        eq(play.querySelector('.pd-reach [fill="#e27a36"]').style.fill,choose(rest),'stretching paw');
        eq(icon.querySelector('[fill="#ffb24c"]').style.fill,choose(rest),'portrait');
        eq(head(rest).innerHTML,head(stage).innerHTML,'the walk reuses all face markings');
        paintCoat(rest,'ginger');
        eq(choose(rest),'','restored ginger');
        eq(rest.querySelectorAll('[data-coat-mark]').length,0,'restored markings');
        eq(rest.querySelectorAll('path').length,source.content.querySelectorAll('.pd-rest path,.pd-high-five path').length,'original geometry');
        paintCoat(rest,id);
        document.body.append(row);
      }
      eq(portraits.size,coats.length,'visually distinct portraits');
      const panel=document.createElement('div');panel.id='pd-launcher';
      const room=document.createElement('div');room.className='pd-desk';room.dataset.roaming='peek';
      room.innerHTML=desk;panel.append(room);
      const stage=document.createElement('div');stage.className='pd-cat-stage';stage.innerHTML=walker;
      panel.append(stage);
      const peek=room.querySelector('.pd-cat-head').cloneNode(true);
      peek.setAttribute('class','pd-peek');
      room.querySelector('.pd-window-glass').append(peek);
      const palette=coatIcon('tuxedo');room.append(palette);
      const fixed=palette.outerHTML;
      for(const [id] of coats){
        paintCoat(room,id);
        eq(palette.outerHTML,fixed,'unrelated portrait unchanged');
        const fur=room.querySelector('.pd-hind [fill="#ffad47"]').style.fill;
        eq(stage.querySelector('.pd-striding-body > [fill="#ffad47"]').style.fill,fur,'live coat while walking');
        eq(peek.querySelector('[fill="#ffb24c"]').style.fill,fur,'peek face');
        eq(room.querySelectorAll('[data-piece] path[style*="fill:"]').length,0,'furniture colours are unchanged');
      }
      paintCoat(room,'invalid');
      eq(room.dataset.coat,'ginger','invalid coat safely ignored');
      return portraits.size;
    }''',[source,asset('room-walker.svg')])
    if path:=os.getenv('PLATINUM_COAT_SHOT'):
        p.screenshot(path=path,full_page=True)
    print(f'PASS {counts} coats, resting, moving, playing, portrait, repeated change and original coat')
    browser.close()
