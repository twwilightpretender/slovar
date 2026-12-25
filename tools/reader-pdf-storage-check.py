"""Regression test for local PDF originals in temporary browser profiles.

Run python3 tools/reader-pdf-storage-check.py dist chromium webkit firefox
after installing the corresponding Playwright browsers and PyMuPDF.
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


def records(page, detach=False):
    return page.evaluate(
        """detach => new Promise((resolve, reject) => {
        const open=indexedDB.open('slovar-reader-books-v1');
        open.onerror=()=>reject(open.error);
        open.onsuccess=()=>{
            const db=open.result, tx=db.transaction('sections',detach?'readwrite':'readonly');
            const store=tx.objectStore('sections'), req=store.getAll();
            req.onsuccess=()=>{
                if(detach) for(const record of req.result) if(record.blob)store.delete(record.id);
            };
            tx.onabort=()=>reject(tx.error);
            tx.oncomplete=()=>{
                db.close();
                resolve(req.result.map(r=>r.blob?.constructor.name || 'section'));
            };
        };
    })""",
        detach,
    )


def exercise(page, url, directory):
    page.add_init_script("localStorage.setItem('pd-public-analytics-basic-v3','no')")
    page.goto(url + "?platinum=0")
    page.locator("#reader-open").click()
    source = directory / "source.pdf"
    pdf["fixture"](source)
    original = source.read_bytes()
    pdf["upload"](page, source)
    first = records(page)
    assert first.count("section") == 3 and len(first) == 4, first
    fmt = next(r for r in first if r != "section")
    assert fmt in ("Blob", "File", "ArrayBuffer"), fmt
    page.reload()
    expect(page.locator(".reader-pdf-pin[data-kind=Text]")).to_be_visible()
    page.locator("#reader-settings-toggle").click()
    with page.expect_download() as download:
        page.locator("#reader-archive-export").click()
    archive = directory / "archive.bin"
    download.value.save_as(archive)
    raw = archive.read_bytes()
    end = 12 + int.from_bytes(raw[8:12], "little")
    manifest = json.loads(raw[12:end])
    assert len(manifest["pdfs"]) == 1 and raw[end:] == original
    assert manifest["pdfs"][0]["type"] == "application/pdf"
    # Simulate a book imported before PDF originals were stored.
    records(page, detach=True)
    page.reload()
    with page.expect_file_chooser() as picker:
        page.locator("#reader-pdf-attach").click()
    page.once("dialog", lambda dialog: dialog.accept())
    picker.value.set_files(source)
    expect(page.locator(".reader-pdf-pin[data-kind=Text]")).to_be_visible()
    assert records(page) == first
    page.set_viewport_size({"width": 320, "height": 568})
    page.reload()
    expect(page.locator(".reader-pdf-pin[data-kind=Text]")).to_be_visible()
    # Cancelling pointerdown can silently swallow the following WebKit tap.
    expect(page.locator("[data-pdf-item]").filter(has_text="pensée")).to_be_visible()
    pdf["select"](page, "pensée")
    page.locator("#reader-pdf-underline").tap()
    lines = page.locator(".reader-pdf-marks path[data-mark=Underline]")
    expect(lines).to_have_count(1)
    page.locator("#reader-pdf-undo").tap()
    expect(lines).to_have_count(0)
    page.set_viewport_size({"width": 1440, "height": 960})
    page.reload()
    expect(page.locator(".reader-pdf-pin[data-kind=Text]")).to_be_visible()
    page.locator("#reader-settings-toggle").click()
    page.once("dialog", lambda dialog: dialog.accept())
    page.locator("#reader-delete").click()
    expect(page.locator("#reader-document")).to_have_value("legacy")
    expect(page.locator("#reader-delete")).to_be_enabled()
    assert not records(page)
    # A quota error must abort every section without retrying as bytes.
    page.evaluate("""()=>{
        window.pdfWrites=0;
        const add=IDBObjectStore.prototype.add;
        IDBObjectStore.prototype.add=function(value,...args){
            if (this.name==='sections' && value.blob) {
                window.pdfWrites++;
                throw new DOMException('Storage full', 'QuotaExceededError');
            }
            return add.call(this,value,...args);
        };
    }""")
    page.locator("#reader-file").set_input_files(source)
    expect(page.locator("#reader-error")).to_contain_text("недостаточно места")
    expect(page.locator("#reader-delete")).to_be_enabled()
    assert page.evaluate("window.pdfWrites") == 1 and not records(page)
    expect(page.locator("#reader-document")).to_have_value("legacy")
    assert original == source.read_bytes()
    return fmt


if __name__ == "__main__":
    root = Path(sys.argv[1] if len(sys.argv) > 1 else "dist").resolve()
    assert (root / "index.html").is_file(), root
    with pdf["serve"](root) as origin, sync_playwright() as pw:
        for engine in sys.argv[2:] or ["chromium"]:
            opts = (
                {"executable_path": os.getenv("SLOVAR_BROWSER") or shutil.which("chromium")}
                if engine == "chromium"
                else {}
            )
            with (
                tempfile.TemporaryDirectory() as temp,
                getattr(pw, engine).launch(**opts) as browser,
            ):
                page = browser.new_page(
                    viewport={"width": 1440, "height": 960}, accept_downloads=True, has_touch=True
                )
                page.set_default_timeout(12000)
                fmt = exercise(page, origin, Path(temp))
                print(
                    f"PASS {engine} {browser.version} ({fmt}), reload, exact archive, reattach, touch, undo, delete, quota refusal"
                )
