"""End-to-end, local-only PDF round trip. Requires PyMuPDF, Playwright and Chromium.

Run after a public build with python3 tools/reader-pdf-annotations-check.py [dist].
Set SLOVAR_BROWSER for a different Chromium executable and SLOVAR_PDF_EVIDENCE
to retain synthetic annotated files and screenshots in a new directory.
"""
import contextlib
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import shutil
import sys
import tempfile
import threading

import fitz
from playwright.sync_api import sync_playwright, expect


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextlib.contextmanager
def serve(directory):
    with ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=directory)) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/'
        finally:
            server.shutdown()
            thread.join()


def fixture(path, case='standard'):
    with fitz.open() as doc:
        page = doc.new_page(width=540, height=720)
        page.insert_text((60, 110), "La pensée commence", fontsize=16)
        page.insert_text((60, 135), "par une question.", fontsize=16)
        page.insert_text((310, 110), "Seconde colonne", fontsize=16)
        page.insert_link({'kind':fitz.LINK_URI, 'from':fitz.Rect(310, 95, 445, 115),
                              'uri':'https://example.invalid/'})
        page.add_text_annot((40, 220), 'External note')
        page = doc.new_page(width=540, height=720)
        page.insert_text((80, 175), "Phrase tournée", fontsize=16)
        page.set_cropbox(fitz.Rect(30, 50, 490, 660))
        page.set_rotation(90)
        page = doc.new_page(width=540, height=720)
        page.draw_rect((25, 30, 520, 690), fill=(.95, .95, .95))
        doc.set_toc([[1, 'Chapitre', 1], [1, 'Image', 3]])
        if case == 'signed':
            xref = doc.get_new_xref()
            doc.update_object(xref, '<< /Type /Sig /ByteRange [0 1 4 5] >>')
            doc.xref_set_key(doc.pdf_catalog(), 'Perms', f'<< /DocMDP {xref} 0 R >>')
        if case == 'unsupported':
            page.add_rect_annot((20, 40, 100, 110))
        if case == 'encrypted':
            doc.save(path, owner_pw='synthetic', user_pw='', permissions=fitz.PDF_PERM_PRINT,
                     encryption=fitz.PDF_ENCRYPT_AES_256)
        else:
            doc.save(path)


def notes(page):
    return page.evaluate("""async()=>new Promise(resolve=>{
      const r=indexedDB.open('slovar-reader-research-v1');
      r.onsuccess=()=>{
        const db=r.result,req=db.transaction('notes').objectStore('notes').getAll();
        const lib=JSON.parse(localStorage.getItem('reader-library-v1'));
        const id=lib.documents.find(x=>x.id===lib.active).book.id;
        req.onsuccess=()=>{db.close();resolve(req.result.filter(n=>n.bookId===id))};
      }
    })""")


def select(page, first, last=None):
    page.evaluate("""([a,b])=>{
      const spans=[...document.querySelectorAll('#reader-pdf-original [data-pdf-item]')];
      const first=spans.find(x=>x.textContent.includes(a)).firstChild;
      const last=spans.find(x=>x.textContent.includes(b)).firstChild;
      getSelection().setBaseAndExtent(first,first.textContent.indexOf(a),last,last.textContent.indexOf(b)+b.length);
    }""", [first, last or first])
    expect(page.locator('#reader-pdf-highlight')).to_be_enabled()


def upload(page, file):
    before = page.locator('#reader-document').input_value()
    page.locator('#reader-file').set_input_files(file)
    expect(page.locator('#reader-document')).not_to_have_value(before)
    expect(page.locator('#reader-document')).to_be_enabled()
    expect(page.locator('#reader-pdf-save')).to_be_visible()
    expect(page.locator('.reader-pdf-pin[data-kind=Text]')).to_be_visible()


def export(page, path):
    with page.expect_download(timeout=12000) as download:
        page.locator('#reader-pdf-save').click()
    assert download.value.suggested_filename.endswith('-annotated.pdf')
    download.value.save_as(path)


def annotate(page, first, mobile=False):
    select(page, first)
    page.locator('#reader-pdf-palette').click()
    page.locator('[data-color="#56baff"]').click()
    expect(page.locator('#reader-pdf-underline')).to_be_enabled()
    if mobile:
        page.locator('#reader-pdf-underline').tap()
    else:
        page.locator('#reader-pdf-underline').click()
    line = page.locator('.reader-pdf-marks path[data-mark=Underline]')
    expect(line).to_have_count(1)
    assert line.evaluate('el=>el.getTotalLength()>1 && parseFloat(getComputedStyle(el).strokeWidth)>0')


def comment(page, text):
    dialog = page.locator('.reader-pdf-comment')
    dialog.locator('textarea').fill(text)
    dialog.locator('button').last.click()
    expect(dialog).not_to_be_visible()


def inspect(original, output, edit=None, expected='Русский комментарий'):
    with fitz.open(original) as before, fitz.open(output) as doc:
        assert doc.get_toc() == before.get_toc()
        assert doc[0].get_links()[0]['uri'] == before[0].get_links()[0]['uri']
        for i in range(len(doc)):
            assert doc[i].get_text() == before[i].get_text()
            assert doc[i].cropbox == before[i].cropbox
            assert doc[i].rotation == before[i].rotation
        for i, count in enumerate([3, 1, 1]):
            page = doc[i]
            annotations = list(page.annots())
            assert len(annotations) == count, (i, annotations)
            by_kind = {a.type[1]: a for a in annotations}
            if i == 0:
                assert by_kind['Text'].info['content'] == 'External note'
                marker = by_kind['Highlight']
                assert marker.info['content'] == expected, marker.info
                assert len(marker.vertices) == 8
                for j, phrase in enumerate(['La pensée commence', 'par une question.']):
                    expected_rect = page.search_for(phrase)[0]
                    rect = fitz.Quad(marker.vertices[j*4:j*4+4]).rect
                    assert abs(rect.x0-expected_rect.x0)<2 and abs(rect.x1-expected_rect.x1)<2, (rect, expected_rect)
                    assert rect.contains((expected_rect.tl + expected_rect.br)*.5), (rect, expected_rect)
                if edit:
                    marker.set_info(content='Исправлено в MuPDF')
                    marker.update()
            if i < 2:
                line = by_kind['Underline']
                text = 'Seconde colonne' if i == 0 else 'Phrase tournée'
                target = page.search_for(text)[0]
                rect = fitz.Quad(line.vertices).rect
                assert rect.contains((target.tl + target.br)*.5), (rect, target)
                assert abs(rect.x0-target.x0)<2 and abs(rect.x1-target.x1)<2, (rect, target)
                assert abs(line.colors['stroke'][2]-1)<.01
                for ann in annotations:
                    assert ann.get_pixmap().width, ann
            else:
                point = by_kind['Text']
                assert point.info['content'] == 'Без текста'
                assert abs((point.rect.x0+point.rect.x1)/2-216) <= 2
                assert abs((point.rect.y0+point.rect.y1)/2-144) <= 2
        if edit:
            doc.save(edit)


def touch_tools(browser, url, directory):
    page = browser.new_page(viewport={'width':320,'height':568},has_touch=True,is_mobile=True)
    page.add_init_script("localStorage.setItem('pd-public-analytics-basic-v3','no');localStorage.setItem('pd-lang','en')")
    page.goto(url+'?platinum=1')
    page.locator('#pd-launcher .pd-choice button').last.tap()
    page.locator('#pd-launcher [data-pd-action=reader]').tap()
    upload(page, directory/'source.pdf')
    expect(page.locator('#reader-pdf-save')).to_have_text('Save PDF')
    cdp = page.context.new_cdp_session(page)
    target = page.locator('[data-pdf-item]').filter(has_text='commence').bounding_box()
    point = {'x':target['x']+target['width']*.75,'y':target['y']+target['height']*.5}
    cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[point]})
    page.wait_for_function('getSelection().toString()==="commence"', timeout=2000)
    cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    assert page.locator('#reader-panel').evaluate('el=>el.clientWidth>0 && el.scrollWidth<=el.clientWidth+1')
    page.screenshot(path=directory/'platinum-touch.png')
    page.locator('#reader-pdf-highlight').tap()
    expect(page.locator('.reader-pdf-pin[data-kind=Highlight]')).to_be_visible()
    assert any(n['quote']=='commence' for n in notes(page))
    page.touchscreen.tap(point['x'], point['y'])
    expect(page.locator('.workspace')).to_have_attribute('data-reader','dictionary')
    page.close()


def picker(page):
    # The OS dialog cannot run in headless mode. The stub returns a matching
    # snapshot, and records whether the app actually requested a write.
    page.locator('#reader-settings-toggle').click()
    page.locator('.reader-pdf-zoom input[type=checkbox]').check()
    page.locator('#reader-settings-toggle').click()
    choose = page.locator('dialog[open].reader-book-dialog > button').first
    for accept in [False, True]:
        page.locator('#reader-pdf-save').click()
        page.once('dialog',lambda d:d.accept() if accept else d.dismiss())
        choose.click()
        expect(page.locator('#reader-pdf-save')).to_be_enabled()
        assert page.evaluate('window.writes')==int(accept)
    page.evaluate("window.chosen=new File(['different'],'other.pdf')")
    page.locator('#reader-pdf-save').click()
    choose.click()
    expect(page.locator('#reader-error')).to_contain_text('отличается')
    assert page.evaluate('window.writes')==1


def exercise(browser, url, directory):
    source, output, edited = [directory / f'{name}.pdf' for name in ['source', 'copy', 'external-edit']]
    fixture(source)
    raw = source.read_bytes()
    context = browser.new_context(viewport={'width': 1440, 'height': 960}, accept_downloads=True, has_touch=True)
    page = context.new_page()
    page.add_init_script("localStorage.setItem('pd-public-analytics-basic-v3','no')")
    page.add_init_script("""window.writes=0;
      document.addEventListener('change',e=>{
        if(e.target.id==='reader-file')window.chosen=e.target.files[0];
      },true);
      window.showSaveFilePicker=async()=>({
        getFile:async()=>window.chosen,createWritable:async()=>({
          write:async blob=>{if(blob.size>0&&blob.type==='application/pdf')window.writes++;},
          close:async()=>{}
        })
      })""")
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: print(msg.text) if msg.type == 'error' else None)
    page.set_default_timeout(6000)
    page.goto(url+'?platinum=0')
    page.wait_for_function('!!navigator.serviceWorker.controller', timeout=20000)
    context.set_offline(True)
    page.locator('#reader-open').click()
    upload(page, source)
    assert [n['comment'] for n in notes(page)] == ['External note']
    first, last = 'La pensée commence', 'par une question.'
    # Exercise pointer drag over two text runs with an adjacent second column.
    a, b = [page.locator('[data-pdf-item]').filter(has_text=phrase).bounding_box() for phrase in [first, last]]
    page.mouse.move(a['x']+.5, a['y']+a['height']/2)
    page.mouse.down()
    page.mouse.move(b['x']+b['width']-.5, b['y']+b['height']/2, steps=12)
    page.mouse.up()
    expect(page.locator('#reader-pdf-highlight')).to_be_enabled()
    page.locator('#reader-pdf-highlight').click()
    expect(page.locator('.reader-pdf-marks path[data-mark=Highlight]')).to_be_visible()
    marker = next(n for n in notes(page) if n['pdf']['kind']=='Highlight')
    assert marker['quote'] == first+'\n'+last, marker
    assert len(marker['pdf']['coords']) == 16 and marker['pdf']['color'] == '#ffdf35'
    page.locator('.reader-pdf-pin[data-kind=Highlight]').click()
    comment(page, 'Русский комментарий')
    page.locator('#reader-pdf-undo').click()
    expect(page.locator('.reader-pdf-pin[data-kind=Highlight]')).to_have_attribute('title','Добавить комментарий')
    page.locator('.reader-pdf-pin[data-kind=Highlight]').click()
    comment(page, 'Русский комментарий')
    annotate(page, 'Seconde colonne')
    page.locator('#reader-pdf-undo').click()
    expect(page.locator('.reader-pdf-marks path[data-mark=Underline]')).to_have_count(0)
    annotate(page, 'Seconde colonne')
    page.screenshot(path=directory/'desktop.png')
    page.locator('#reader-settings-toggle').click()
    page.locator('#reader-pdf-plus').click()
    page.locator('#reader-settings-toggle').click()
    expect(page.locator('.reader-pdf-marks path[data-mark=Highlight]')).to_be_visible()
    assert next(n for n in notes(page) if n['id']==marker['id'])['pdf']==marker['pdf']
    page.locator('.reader-book-nav > button').last.click()
    expect(page.locator('[data-pdf-item]').filter(has_text='tournée')).to_be_visible()
    annotate(page, 'Phrase tournée')
    page.screenshot(path=directory/'rotation.png')
    page.locator('.reader-book-nav > button').last.click()
    expect(page.locator('#reader-pdf-original .reader-pdf-status')).to_be_visible()
    page.locator('#reader-pdf-note').click()
    sheet = page.locator('.reader-pdf-sheet').bounding_box()
    page.mouse.click(sheet['x']+sheet['width']*.4, sheet['y']+sheet['height']*.2)
    comment(page, 'Без текста')
    expect(page.locator('.reader-pdf-pin')).to_be_visible()
    export(page, output)
    inspect(source, output, edited)
    assert page.evaluate('window.writes')==0
    picker(page)
    assert source.read_bytes() == raw
    upload(page, edited)
    imported = notes(page)
    assert len(imported)==5, imported
    note = next(n for n in imported if n['comment']=='Исправлено в MuPDF')
    assert note['quote']==first+'\n'+last, note
    page.locator('.reader-pdf-pin[data-kind=Highlight]').click()
    comment(page, 'Изменено в Platinum')
    page.locator('.reader-research > button[aria-controls=reader-notes]').click()
    search = page.locator('.reader-note-filter')
    for term in ['Без текста','Изменено в Platinum','pensée']:
        search.fill(term)
        expect(page.locator('#reader-notes article')).to_have_count(1)
    page.locator('.reader-notes-head button').last.click()
    for i in (1, 2):
        copy = directory/f'roundtrip{i}.pdf'
        export(page, copy)
        inspect(source, copy, expected='Изменено в Platinum')
    page.reload()
    expect(page.locator('.reader-pdf-pin[data-kind=Highlight]')).to_be_visible()
    assert len(notes(page))==5
    page.set_viewport_size({'width':320,'height':568})
    page.wait_for_timeout(500)
    page.screenshot(path=directory/'mobile.png')
    assert page.locator('#reader-panel').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
    annotate(page, 'pensée', True)
    page.locator('#reader-pdf-undo').tap()
    expect(page.locator('.reader-pdf-marks path[data-mark=Underline]')).to_have_count(0)
    page.set_viewport_size({'width':1440,'height':960})
    for case, reason in [('signed','подписи'),('encrypted','зашифрован'),('unsupported','неподдерживаемые')]:
        path = directory/(case+'.pdf')
        fixture(path, case)
        upload(page, path)
        annotate(page, 'pensée')
        before = notes(page)
        if case == 'unsupported':
            seen = []
            def refuse(dialog):
                seen.append(dialog.message)
                dialog.dismiss()
            page.once('dialog', refuse)
            page.locator('#reader-pdf-save').click()
            expect(page.locator('#reader-pdf-save')).to_be_enabled()
            assert reason in seen[0], seen
            page.once('dialog', lambda d:d.accept())
            export(page, directory/'preserved.pdf')
            with fitz.open(directory/'preserved.pdf') as doc:
                assert any(a.type[1]=='Square' for a in doc[2].annots())
        else:
            page.locator('#reader-pdf-save').click()
            expect(page.locator('#reader-error')).to_contain_text(reason)
        assert before == notes(page)
    assert not errors, errors
    context.close()
    touch_tools(browser,url,directory)
    print('PASS offline Chromium and independent PyMuPDF round trip, 2 lines, 2 columns, rotation, crop, zoom, touch tools, undo, point notes, links, TOC, text, search, repeat saves, signature, encryption and unsupported markup safeguards.')


if __name__ == '__main__':
    root = Path(sys.argv[1] if len(sys.argv)>1 else 'dist').resolve()
    assert (root/'index.html').is_file(), root
    with tempfile.TemporaryDirectory() as temp, serve(root) as origin, sync_playwright() as pw:
        directory = Path(os.environ.get('SLOVAR_PDF_EVIDENCE', temp)).resolve()
        directory.mkdir(exist_ok=directory==Path(temp))
        browser = pw.chromium.launch(executable_path=os.getenv('SLOVAR_BROWSER') or shutil.which('chromium'))
        try:
            exercise(browser, origin, directory)
        finally:
            browser.close()
