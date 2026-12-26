"""Fresh-profile Electron check. Run as for smoke.py with optional PLATINUM_TUTOR_STAGE=.../desktop."""
import os
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright, expect
from smoke import cmd, launch


def capture(view, name):
    if folder := os.getenv('PLATINUM_TUTOR_SHOTS'):
        view.screenshot(path=str(Path(folder)/('Platinum-08-'+name+'.png')))


def data(page):
    return page.evaluate("JSON.parse(localStorage.getItem('pd-tutor-v1') || '{}')")


def check_width(page, tutor):
    for width, height in [(760, 560), (375, 750), (1280, 800)]:
        page.set_viewport_size(dict(width=width, height=height))
        assert tutor.evaluate('d=>d.scrollWidth<=d.clientWidth+1'), (width, tutor.inner_text()[:100])


def answer_from_text(prompt, text):
    # Solve reordered questions from the displayed chapter. Do not query
    # the answer key or assume a fixed position for a correct choice.
    if '___' in prompt:
        pattern = re.escape(prompt).replace('___', r"([\w'’-]+)")
        hit = re.search(pattern, ' '.join(text.split()), re.IGNORECASE)
        assert hit, prompt
        return hit.group(1)
    letters = sorted(prompt.replace(' · ', '').lower())
    words = {w for w in re.findall(r'\w+', text) if sorted(w.lower()) == letters}
    assert words, prompt
    return next(iter(words))


def round_trip(tutor, text, practice):
    screens = tutor.locator('#tutor-results:visible, #tutor-prompt:visible')
    for index in range(20):
        screens.first.wait_for()
        if tutor.locator('#tutor-results').is_visible():
            return index
        prompt = tutor.locator('#tutor-prompt').inner_text().strip()
        answer = answer_from_text(prompt, text)
        if not index:
            capture(tutor, 'Practice' if practice else 'Exam')
        wrong = practice and index == 0
        choices = tutor.locator('#tutor-choices button:not(#tutor-skip):not(#tutor-submit):visible')
        if choices.count():
            labels = [x.strip().lower() for x in choices.all_text_contents()]
            assert labels.count(answer.lower()) == 1, (prompt, labels)
            position = labels.index(answer.lower())
            choices.nth((position + int(wrong)) % len(labels)).click()
        else:
            tutor.locator('#tutor-input').fill('incorrect' if wrong else answer)
            tutor.locator('#tutor-submit').click()
        expect(tutor.locator('.tt-feedback')).to_have_attribute('data-result', 'miss' if wrong else 'right')
        if not practice:
            expect(tutor.locator('#tutor-known')).to_have_count(0)
        tutor.locator('#tutor-next').click()
    raise AssertionError('The practice or exam did not end')


def exercise(page):
    page.click('#desktop-skip')
    page.click('#pd-tutor-open')
    tutor = page.locator('#pd-tutor[open]')
    expect(tutor.locator('#tutor-book')).to_have_value(':sample')
    for lang, title in [('fr','Une petite lumière'), ('de','Ein kleines Licht'), ('en','A little light')]:
        tutor.locator('#tutor-language').select_option(lang)
        expect(tutor.locator('#tutor-chapter option').first).to_contain_text(title)
    for n in (15, 30, 60, 5):
        option = tutor.locator(f'[data-minutes="{n}"]')
        option.click()
        expect(option).to_have_attribute('aria-pressed', 'true')
    expect(tutor.locator('#tutor-start')).to_be_enabled()
    check_width(page, tutor)
    capture(tutor, 'Tutor')
    tutor.locator('#tutor-read').click()
    expect(tutor.locator('#tutor-finish-reading')).to_be_visible()
    text = tutor.locator('.tt-text').inner_text()
    assert 'the window of the library' in text
    capture(tutor, 'Reading')
    tutor.locator('.tt-back').click()
    expect(tutor.locator('#tutor-start')).to_be_enabled()
    expect(tutor.locator('#tutor-exam')).to_be_hidden()
    tutor.locator('#tutor-start').click()
    practices = round_trip(tutor, text, True)
    assert practices == 6, practices  # Five new questions, one retry.
    capture(tutor, 'Review')
    before = data(page)
    assert before['minutes'] == 5 and before['sessions'] == 1 and before['misses']
    expect(tutor.locator('#tutor-retry')).to_be_visible()
    tutor.locator('#tutor-read').click()
    tutor.locator('#tutor-finish-reading').click()
    tutor.locator('#tutor-exam').click()
    questions = round_trip(tutor, text, False)
    assert questions == 4
    capture(tutor, 'Results')
    expect(tutor.locator('#tutor-next-chapter')).to_be_visible()
    saved = data(page)
    assert saved['exams'] == 1 and saved['courses'][0]['passed'] == saved['courses'][0]['read']
    assert len(saved['courses'][0]['passed']) == 1
    assert saved['perfect'] == 1
    tutor.locator('#tutor-next-chapter').click()
    expect(tutor.locator('#tutor-chapter option:checked')).to_contain_text('An open book')
    expect(tutor.locator('.tt-rewards [data-earned]')).to_have_count(3)
    assert not page.evaluate("JSON.parse(localStorage.getItem('flashcards-v1')||'[]').length")
    assert not page.evaluate("JSON.parse(localStorage.getItem('reader-known-v1:en')||'[]').length")
    return saved


def library(page):
    # Force a match beyond the old 20-book and 1.8 million character limits.
    # This profile is discarded when the test ends.
    first = page.evaluate("""() => {
        const rows = [
            ['River journey','The river was cold. A small boat crossed the river. They watched the river.'],
            ['Two streams','🌙 Both rivers lead to the sea.'],
            ['French book','The river flows here too.'],
            ...Array.from({length:24},(_,i)=>['Snow '+i,'A trip in the snow. '.repeat(4100)]),
            ['Into the valley','🌌 They found the river at night.']
        ];
        const documents = rows.map(([title,text],i)=>{
            const id = crypto.randomUUID();
            localStorage.setItem('reader-text-v1:'+id, text);
            localStorage.setItem('reader-view-v1:'+id,JSON.stringify({editing:false,english:i!==2,french:i===2}));
            return {id,title};
        });
        localStorage.setItem('reader-library-v1', JSON.stringify({documents,active:documents[0].id}));
        return documents[0].id;
    }""")
    page.reload()
    page.click('#pd-tutor-open')
    tutor = page.locator('#pd-tutor[open]')
    tutor.locator('#tutor-book').select_option(first)
    tutor.locator('#tutor-start').click()
    tutor.locator('#tutor-choices').get_by_text('river', exact=True).click()
    # Stop on the first streamed hit, before the next section read resolves.
    # Drive a real button without depending on the machine's scanning speed.
    search = tutor.locator('#tutor-examples')
    search.evaluate('''button => {
        const panel=document.querySelector('.tt-examples');
        const observer=new MutationObserver(()=>{
            if(!panel.querySelector('blockquote')||!panel.querySelector('progress'))return;
            observer.disconnect();
            button.click();
        });
        observer.observe(panel,{childList:true});
    }''')
    search.click()
    other = tutor.locator('.tt-examples blockquote')
    expect(search).to_have_text(re.compile(r'^(?:Повторить поиск|Search again)$'))
    expect(other).to_have_count(1)
    expect(other.locator('mark')).to_have_text('rivers')
    expect(other.locator('button')).to_have_text('Two streams')
    search.click()
    expect(other).to_have_count(2)
    expect(other.last.locator('button')).to_have_text('Into the valley')
    expect(tutor.locator('.tt-examples progress')).to_have_count(0)
    capture(tutor, 'Example')
    tutor.locator('#tutor-known').click()
    expect(tutor.locator('#tutor-known')).to_be_disabled()
    assert page.evaluate("JSON.parse(localStorage['reader-known-v1:en'])") == ['river']
    other.first.locator('button').click()
    expect(page.locator('#reader-page')).to_contain_text('Both rivers lead to the sea.')


if stage := os.getenv('PLATINUM_TUTOR_STAGE'):
    cmd[1] = str(Path(stage)/'test/boot.cjs')
with sync_playwright() as pw, TemporaryDirectory() as name:
    with launch(pw, Path(name)) as (page, _, _):
        saved = exercise(page)
    with launch(pw, Path(name)) as (page, _, _):
        page.click('#pd-tutor-open')
        expect(page.locator('#pd-tutor[open]')).to_be_visible()
        assert data(page) == saved
        library(page)
    print('PASS 1.0.0-rc.2 fresh profile, 5-minute lesson, retry, chapter, exam, restart and book examples')
