"""Desktop acceptance test with the real eight-dictionary Platinum-Start folder.

Run xvfb-run -a python3 -u desktop/test/book_cards.py /path/to/Platinum-Start.
Only temporary profile data and the synthetic book are written.
"""

import json
import signal
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic
from unicodedata import normalize

from lesson import export_to_disk
from playwright.sync_api import expect, sync_playwright
from smoke import launch, ready, wait

deck = "Книга на полке"
sentence = "A brass key lay in the book."
text = sentence + " The book had a blue cover."


def progress(page):
    return page.evaluate("""() => {
        const read = key => JSON.parse(localStorage.getItem(key) || '[]');
        return [read('flashcards-v1'), read('study-memory-v1:flashcards-v1')];
    }""")


def check_quote(page, snapshot):
    assert progress(page) == snapshot
    page.click("#pd-launcher [data-pd-action=cards]")
    page.click(".pd-study-hero .pd-card-primary")
    expect(page.locator(".pd-flash-word")).to_have_text("book")
    page.locator(".pd-card-footer").get_by_role("button", name="К тексту").click()
    wait(page, 'getSelection().toString()==="book"')
    # Both sentences contain "book". Verify the exact occurrence selected.
    prefix = page.evaluate("""()=>{
        const selection=getSelection().getRangeAt(0),before=document.createRange();
        before.selectNodeContents(document.querySelector('#reader-page'));
        before.setEnd(selection.startContainer,selection.startOffset);
        return before.toString();
    }""")
    assert prefix == text[: text.index("book")], prefix
    expect(page.locator("#reader-text")).to_have_value(text)
    assert progress(page) == snapshot


def export_reader(page, profile, document):
    page.click("#reader-settings-toggle")
    page.click("#reader-archive-export")
    deadline = monotonic() + 10
    while monotonic() < deadline:
        for path in profile.glob("*.slovar-archive"):
            raw = path.read_bytes()
            end = 12 + int.from_bytes(raw[8:12], "little")
            if len(raw) < end or end == 12:
                continue
            assert raw[:8] == b"SLVRAR01"
            manifest = json.loads(raw[12:end])
            assert manifest["library"]["active"] == document
            assert any(
                value == text
                for key, value in manifest["storage"]
                if key.startswith("reader-text-v1")
            )
            return path
        page.wait_for_timeout(100)
    raise AssertionError("The desktop did not write the reader archive")


def run(pw, profile, target):
    # The test-only Electron file picker returns this path from the native File menu.
    source = profile / "отрывок été.txt"
    source.write_text(text, encoding="utf-8")
    with launch(pw, profile) as (page, _, process):
        page.click("#desktop-folder")
        ready(page)
        process.send_signal(signal.SIGUSR2)
        wait(page, 'localStorage.getItem("reader-library-v1")?.includes("отрывок")')
        expect(page.locator("#reader-text")).to_have_value(text)
        document = page.evaluate('JSON.parse(localStorage.getItem("reader-library-v1")).active')
        print("Native book import", document)
        page.click("#reader-settings-toggle")
        page.click("#reader-coverage")
        page.select_option("#coverage-language", "en")
        page.click("#coverage-picks")
        page.fill("#study-words input", "book")
        page.click(".study-create-set")
        expect(page.locator("#book-count")).to_have_value("1")
        page.fill("#book-deck", deck)
        page.check("#book-translation")
        page.check("#book-definition")
        print("Sources", page.locator(".book-sources:visible").all_inner_texts())
        page.click("#book-preview")
        answers = page.locator("#book-cards textarea")
        expect(answers).to_have_count(1)
        back = answers.first.input_value()
        assert "FreeDict+WikDict" in back and "WordNet" in back
        assert sentence in back
        assert "книг" in normalize("NFD", back).replace("\u0301", "").lower()
        assert "written" in back.lower()
        page.click("#book-submit")
        expect(page.locator(".pd-flash-word")).to_have_text("book")
        page.click(".pd-flash-face")
        page.click("[data-rating=good]")
        wait(page, 'JSON.parse(localStorage.getItem("flashcards-v1"))[0].reviews===1')
        [card], [trace] = progress(page)
        key, created, reviews, memory = trace
        assert (key, created, reviews) == (card["id"], card["createdAt"], 1)
        assert memory[0][:4] == [card["due"], card["interval"], 1, "good"]
        assert card["stats"]["last"] == "good" and card["front"] == "book"
        assert card["sourceId"].startswith("slovar:reader:en:")
        assert card["sourceId"].endswith(document)
        assert card["entryId"] == text.index("book")
        assert card["deck"] == deck and card["back"] == back
        assert card["due"] > page.evaluate("Date.now()")
        page.wait_for_selector(".pd-finished")
        page.click(".pd-card-top button:first-child")
        page.click(".pd-study-nav [data-page=today]")
        page.click("[data-side=reverse]")
        page.click(".pd-start")
        expect(page.locator(".pd-flash-word")).to_have_text(back.splitlines()[0])
        page.click(".pd-flash-face")
        expect(page.locator(".pd-flash-answer")).to_have_text("book")
        page.click(".pd-rating-mode")
        page.click("[data-rating=easy]")
        page.wait_for_selector(".pd-finished")
        snapshot = progress(page)
        [card], [second] = snapshot
        key, created, reviews, memory = second
        assert (key, created, reviews) == (card["id"], card["createdAt"], 2)
        assert memory[0] == trace[3][0], "Reverse review changed the forward schedule"
        assert memory[1][2:4] == [1, "easy"] and memory[1][0] > memory[0][0]
        assert card["stats"]["last"] == "easy" and card["reviews"] == 2
        print("PASS real translation, definition, context and separate Good/Easy reviews")

    with launch(pw, profile) as (page, _, _process):
        ready(page)
        assert progress(page) == snapshot
        backup = export_to_disk(page, profile, dict(card, memory=memory))
        page.keyboard.press("Escape")
        check_quote(page, snapshot)
        archive = export_reader(page, profile, document)
        assert source.read_text(encoding="utf-8") == text
        print(
            "PASS restart preserved the answer, schedule and exact quote. Exported JSON and reader archive"
        )

    with launch(pw, target) as (page, _, _process):
        assert progress(page) == [[], []]
        page.click("#desktop-transfer")
        transfer = page.locator("#desktop-study-transfer")
        transfer.locator("input[type=file]").set_input_files(backup)
        transfer.get_by_role("button", name="Добавить новые").click()
        assert progress(page) == snapshot
        with page.expect_file_chooser() as picker:
            page.click("#desktop-reader-archive")
        picker.value.set_files(archive)
        with page.expect_navigation(wait_until="load"):
            page.click("#reader-archive-restore")
        if page.locator("#desktop-welcome[open]").count():
            page.click("#desktop-skip")
        check_quote(page, snapshot)
        print(
            "PASS both exports restored into a fresh profile with the exact source and review history"
        )

    with launch(pw, target) as (page, _, _process):
        check_quote(page, snapshot)
        print("PASS imported source and card persisted after an independent restart")


if __name__ == "__main__":
    with TemporaryDirectory() as name, TemporaryDirectory() as target, sync_playwright() as pw:
        run(pw, Path(name), Path(target))
