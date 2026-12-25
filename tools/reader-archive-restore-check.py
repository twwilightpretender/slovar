"""Integration test for the reader archive in isolated Chromium profiles.

Run after a public build with python3 tools/reader-archive-restore-check.py dist.
Requires Playwright, Chromium and PyMuPDF.
"""

import json
import os
import runpy
import shutil
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

pdf = runpy.run_path(str(Path(__file__).with_name("reader-pdf-annotations-check.py")))
active = "reader-archive-active-v1"
pending = "reader-archive-pending-v1"


def reader(browser, url):
    context = browser.new_context(viewport={"width": 1366, "height": 920}, accept_downloads=True)
    page = context.new_page()
    page.add_init_script("localStorage.setItem('pd-public-analytics-basic-v3','no')")
    page.set_default_timeout(10000)
    page.goto(url + "?platinum=0")
    page.locator("#reader-open").click()
    expect(page.locator("#reader-archive-preview")).to_be_attached()
    return page


def settings(p):
    if not p.locator("#reader-archive-preview").is_visible():
        p.locator("#reader-settings-toggle").click()


def export_archive(page, path):
    settings(page)
    with page.expect_download() as download:
        page.locator("#reader-archive-export").click()
    download.value.save_as(path)
    page.locator("#reader-settings-toggle").click()
    raw = path.read_bytes()
    end = 12 + int.from_bytes(raw[8:12], "little")
    return json.loads(raw[12:end]), raw[end:]


def preview(p, path):
    settings(p)
    with p.expect_file_chooser() as picker:
        p.locator("#reader-archive-preview").click()
    picker.value.set_files(path)
    modal = p.locator("#reader-archive-dialog")
    expect(modal).to_be_visible()
    return p.locator("#reader-archive-restore"), p.locator("#reader-archive-status")


def confirm(page, button):
    expect(button).to_be_enabled()
    with page.expect_navigation(wait_until="domcontentloaded", timeout=12000):
        button.click()
    expect(page.locator("#reader-archive-preview")).to_be_attached()
    assert page.evaluate("key=>localStorage.getItem(key)", active)
    assert not page.evaluate("key=>localStorage.getItem(key)", pending)


def exercise(browser, url, work):
    source = work / "fixture.pdf"
    pdf["fixture"](source)
    page = reader(browser, url)
    pdf["upload"](page, source)
    pdf["select"](page, "pensée")
    page.locator("#reader-pdf-highlight").click()
    page.locator(".reader-pdf-pin[data-kind=Highlight]").click()
    pdf["comment"](page, "Кириллица в архиве")
    page.evaluate("""()=>{
      const lib=JSON.parse(localStorage.getItem('reader-library-v1'));
      const {id,book}=lib.documents.find(d=>d.id===lib.active);
      localStorage.setItem('reader-bookmarks-v1:'+book.id,JSON.stringify([{id:crypto.randomUUID(),documentId:id,offset:3,title:'Закладка',created:new Date().toISOString()}]));
      localStorage.setItem('reader-text-v1','Вторая книга');
      localStorage.setItem('reader-known-v1:fr','["livre"]');
      localStorage.setItem('reader-skip-v1:fr:123abc','["demain"]');
    }""")
    archive = work / "book.slovar-archive"
    manifest, original = export_archive(page, archive)
    assert original == source.read_bytes()
    assert len(manifest["notes"]) == 2
    assert ["reader-known-v1:fr", '["livre"]'] in manifest["storage"]
    assert ["reader-skip-v1:fr:123abc", '["demain"]'] in manifest["storage"]
    button, status = preview(page, archive)
    expect(status).to_contain_text("уже есть данные")
    expect(button).to_be_disabled()
    page.locator("#reader-archive-cancel").click()
    assert not page.evaluate("key=>localStorage.getItem(key)", active)
    page.context.close()
    print("PASS export and refusal in the source profile")
    page = reader(browser, url)
    button, status = preview(page, archive)
    expect(status).to_contain_text("Архив проверен")
    expect(button).to_be_enabled()
    page.locator("#reader-archive-cancel").click()
    assert not page.evaluate("key=>localStorage.getItem(key)", active)
    button, status = preview(page, archive)
    expect(button).to_be_enabled()
    confirm(page, button)
    expect(page.locator(".reader-pdf-pin[data-kind=Highlight]")).to_be_visible()
    page.reload()
    expect(page.locator(".reader-pdf-pin[data-kind=Highlight]")).to_be_visible()
    expect(page.locator("[data-pdf-item]").filter(has_text="pensée")).to_be_visible()
    page.locator(".reader-pdf-pin[data-kind=Highlight]").click()
    expect(page.locator(".reader-pdf-comment textarea")).to_have_value("Кириллица в архиве")
    page.locator(".reader-pdf-comment button").first.click()
    after, original2 = export_archive(page, work / "again.slovar-archive")
    assert original2 == original
    for name in ["library", "notes", "sections", "pdfs"]:
        assert manifest[name] == after[name], name
    store = dict(after["storage"])
    for k, v in manifest["storage"]:
        if not k.startswith("reader-view-v1"):
            assert store.get(k) == v, (k, v, store.get(k))
    print("PASS restore, two reloads, same IDs, annotations, bookmarks and PDF bytes")
    button, status = preview(page, archive)
    expect(status).to_contain_text("уже есть данные")
    expect(button).to_be_disabled()
    page.context.close()
    return archive


def clean(page):
    assert page.evaluate("""async()=>!Object.keys(localStorage).some(k=>k.startsWith('reader-archive-')) &&
        !(await indexedDB.databases()).some(db=>db.name.startsWith('reader-archive-data-v1:'))""")


def negative(browser, url, work, archive):
    raw = archive.read_bytes()
    end = 12 + int.from_bytes(raw[8:12], "little")

    def rewrite(name, change):
        obj = json.loads(raw[12:end])
        change(obj)
        b = json.dumps(obj, ensure_ascii=False).encode()
        target = work / (name + ".slovar-archive")
        target.write_bytes(raw[:8] + len(b).to_bytes(4, "little") + b + raw[end:])
        return target

    truncated = work / "cut.slovar-archive"
    truncated.write_bytes(raw[:-1])
    invalid = [
        truncated,
        rewrite("unauthorized", lambda m: m["storage"].append(["cloud-key", "value"])),
        rewrite("marks", lambda m: m["storage"].append(["reader-known-v1:en", "[null]"])),
        rewrite("broken", lambda m: m["sections"].pop()),
        rewrite(
            "wrong-reference",
            lambda m: next(n["pdf"] for n in m["notes"] if n["pdf"].get("ref")).update(ref="999999R"),
        ),
        rewrite(
            "wrong-pdf", lambda m: m["sections"][0].update(text=m["sections"][0]["text"] + "x")
        ),
    ]
    page = reader(browser, url)
    for path in invalid:
        button, status = preview(page, path)
        expect(status).to_contain_text("Архив не принят")
        expect(button).to_be_disabled()
        page.locator("#reader-archive-cancel").click()
        clean(page)
    print(
        "PASS truncated archive, foreign key, malformed word list, missing section, wrong PDF reference or text"
    )
    button, status = preview(page, archive)
    expect(button).to_be_enabled()
    page.evaluate("localStorage.setItem('reader-text-v1','Важный текст')")
    button.click()
    expect(status).to_contain_text("Нужен пустой профиль")
    assert page.evaluate("localStorage.getItem('reader-text-v1')") == "Важный текст"
    clean(page)
    page.context.close()
    print("PASS existing text added after preview is preserved")
    page = reader(browser, url)
    button, status = preview(page, archive)
    expect(button).to_be_enabled()
    page.evaluate("""()=>{
        const write=Storage.prototype.setItem;
        Storage.prototype.setItem=function(k,v){
            if(k==='reader-archive-active-v1')throw new DOMException('Full','QuotaExceededError');
            return write.call(this,k,v);
        };
    }""")
    button.click()
    expect(status).to_contain_text("Недостаточно места")
    clean(page)
    print("PASS last-write failure rolled back both databases and staged local data")
    page.reload()
    button, status = preview(page, archive)
    expect(button).to_be_enabled()
    page.evaluate("""()=>{
      const open=IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction=function (...args){
        const tx=open.apply(this,args);
        if(this.name.startsWith('reader-archive-data-v1:') && args[0]==='notes' && args[1]==='readwrite')
           tx.addEventListener('complete',event=>{event.stopImmediatePropagation();window.paused=true;});
        return tx;
      }
    }""")
    button.click()
    page.wait_for_function("window.paused")
    assert page.evaluate("key=>localStorage.getItem(key)", pending)
    assert not page.evaluate("key=>localStorage.getItem(key)", active)
    page.reload()
    page.wait_for_function("key=>!localStorage.getItem(key)", arg=pending)
    clean(page)
    print("PASS reload between IndexedDB commit and activation removed only the unfinished profile")
    legacy = rewrite(
        "legacy",
        lambda m: m.update(
            storage=[
                row
                for row in m["storage"]
                if not row[0].startswith(("reader-known-", "reader-skip-"))
            ]
        ),
    )
    button, status = preview(page, legacy)
    expect(button).to_be_enabled()
    confirm(page, button)
    expect(page.locator(".reader-pdf-pin[data-kind=Highlight]")).to_be_visible()
    page.evaluate(
        """()=>localStorage.setItem('reader-archive-pending-v1',localStorage.getItem('reader-archive-active-v1'))"""
    )
    page.reload()
    expect(page.locator(".reader-pdf-pin[data-kind=Highlight]")).to_be_visible()
    assert not page.evaluate("key=>localStorage.getItem(key)", pending)
    print("PASS pre-choice SLVRAR01 archive and recovery after activation")
    page.context.close()

    page = reader(browser, url)
    page.evaluate("""async()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('slovar-reader-research-v1',1);
      req.onupgradeneeded=()=>{
        const table=req.result.createObjectStore('notes',{keyPath:'id'});
        table.createIndex('documentId','documentId');
      };
      req.onsuccess=()=>{
        const db=req.result,tx=db.transaction('notes','readwrite');
        tx.objectStore('notes').add({id:crypto.randomUUID(),documentId:crypto.randomUUID(),comment:'orphan'});
        tx.oncomplete=()=>{db.close();resolve();};
        tx.onabort=()=>reject(tx.error);
      };
      req.onerror=()=>reject(req.error);
    })""")
    button, status = preview(page, archive)
    expect(status).to_contain_text("уже есть данные")
    expect(button).to_be_disabled()
    clean(page)
    page.context.close()
    print("PASS orphaned notes in a profile without a library block restoration")
    page = reader(browser, url)
    button, status = preview(page, archive)
    expect(button).to_be_enabled()
    other = page.context.new_page()
    other.goto(url + "?platinum=0")
    other.wait_for_function("""async()=> (await navigator.locks.query()).held
        .filter(lock=>lock.name==='slovar-reader-session-v1').length===2""")
    button.click()
    expect(status).to_contain_text("Закройте другие вкладки")
    clean(page)
    page.context.close()
    print("PASS a second reader session prevents activation")


if __name__ == "__main__":
    root = Path(sys.argv[1] if len(sys.argv) > 1 else "dist").resolve()
    assert (root / "index.html").is_file(), root
    with (
        tempfile.TemporaryDirectory() as work,
        pdf["serve"](root) as url,
        sync_playwright() as pw,
        pw.chromium.launch(
            executable_path=os.getenv("SLOVAR_BROWSER") or shutil.which("chromium")
        ) as browser,
    ):
        archive = exercise(browser, url, Path(work))
        negative(browser, url, Path(work), archive)
