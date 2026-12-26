"""Desktop JSON transfer >4k, simulated quota, review, restart and restore."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

from playwright.sync_api import expect, sync_playwright
from smoke import launch, wait


def cards_file(root, offset, count, answer):
    items = [dict(id=f'00000000-0000-4000-8000-{i:012}', sourceId='slovar:manual:en',
                  sourceName='Book', deck='Words', heading=f'word {i}', front=f'word {i}',
                  back=answer, createdAt=1, interval=0, reviews=0, due=1)
             for i in range(offset, offset+count)]
    raw = json.dumps(dict(format='platinum-study', version=1, cards=items),
                     ensure_ascii=False, separators=(',', ':'))
    path = root / f'cards-{offset}.json'
    path.write_text(raw, encoding='utf-8')
    return path, items


def add(page, path, count):
    transfer = page.locator('#desktop-study-transfer')
    transfer.locator('input[type=file]').set_input_files(path)
    expect(transfer.locator('[role=status]')).to_contain_text(f'Новых карточек — {count}')
    transfer.get_by_role('button', name='Добавить новые').click()
    return transfer.locator('[role=status]')


def snapshot(page):
    return page.evaluate("""() => ['flashcards-v1', 'study-memory-v1:flashcards-v1']
        .map(k => JSON.parse(localStorage.getItem(k) || '[]'))""")


def run(pw, source, target):
    path, items = cards_file(source, 0, 4200, 'ответ ' * 39)
    too_big, _ = cards_file(source, 5000, 3000, 'я' * 1200)
    assert 2*1024**2 < path.stat().st_size < 16*1024**2 - too_big.stat().st_size
    with launch(pw, source) as (page, _, _):
        page.click('#desktop-transfer')
        expect(add(page, path, 4200)).to_contain_text('Добавлено карточек — 4200')
        assert snapshot(page) == [items, []]
        # Electron allows more than 16 MiB here. Model a full device
        # only for this write in the disposable test profile.
        page.evaluate('''() => {
            const put = Storage.prototype.setItem;
            Storage.prototype.setItem = function(key, value) {
                if (key === 'flashcards-v1') {
                    Storage.prototype.setItem = put;
                    throw new DOMException('Full', 'QuotaExceededError');
                }
                return put.call(this, key, value);
            };
        }''')
        expect(add(page, too_big, 3000)).to_contain_text('Не удалось добавить карточки. Проверьте свободное место.')
        assert snapshot(page) == [items, []]
        print('PASS 4,200 cards, simulated quota refusal, no partial write')
        page.click('#desktop-skip')
        page.click('#pd-launcher [data-pd-action=cards]')
        page.click('.pd-study-hero .pd-start')
        page.click('.pd-flash-face')
        page.click('[data-rating=good]')
        wait(page, 'JSON.parse(localStorage.getItem("flashcards-v1")).at(-1).reviews===1')
        saved, trace = snapshot(page)
        assert len(saved) == len(items)
        [[key, created, reviews, memory]] = trace
        graded = saved[-1]
        assert (key, created, reviews) == (graded['id'], graded['createdAt'], 1)
        assert [c for c in items if c['id'] != key] == saved[:-1]
    with launch(pw, source) as (page, _, _):
        assert snapshot(page) == [saved, trace]
        cdp = page.context.browser.new_browser_cdp_session()
        cdp.send('Browser.setDownloadBehavior', {'behavior': 'default'})
        page.click('#pd-launcher .pd-progress-button')
        page.click('#pd-collection details summary')
        page.locator('#pd-collection').get_by_role('button', name='Скачать копию').click()
        deadline = monotonic() + 10
        while monotonic() < deadline:
            backup = next(source.glob('Platinum-study-*.json'), None)
            if backup and not list(source.glob('*.crdownload')):
                break
            page.wait_for_timeout(100)
        else:
            raise AssertionError('No backup')
        assert json.loads(backup.read_text(encoding='utf-8'))['cards'] == [
            *saved[:-1], dict(graded, memory=memory)]
    with launch(pw, target) as (page, _, _):
        page.click('#desktop-transfer')
        expect(add(page, backup, 4200)).to_contain_text('Добавлено карточек — 4200')
        assert snapshot(page) == [saved, trace]
        print('PASS review, restart, export to disk and transfer to new profile with FSRS intact')
        page.click('#desktop-skip')
        page.click('#pd-launcher [data-pd-action=coverage]')
        words = [f'sparrow{chr(97+i//20)}{chr(97+i%20)}ox' for i in range(125)]
        page.locator('#coverage-file').set_input_files(
            dict(name='Large.txt', mimeType='text/plain', buffer=' '.join(words).encode()))
        page.select_option('#coverage-language', 'en')
        page.click('#coverage-picks')
        page.click('.study-create-set')
        page.fill('#book-count', '125')
        page.click('#book-preview')
        answers = page.locator('#book-cards textarea')
        expect(answers).to_have_count(100)
        answers.first.fill('изменено на первой странице')
        page.locator('#book-cards').get_by_role('button', name='Дальше').first.click()
        expect(answers).to_have_count(25)
        page.locator('#book-cards section input[type=checkbox]:visible').first.uncheck()
        page.locator('#book-cards').get_by_role('button', name='Назад').first.click()
        expect(answers.first).to_have_value('изменено на первой странице')
        page.click('#book-submit')
        page.wait_for_selector('.pd-flash-face')
        expanded, restored_trace = snapshot(page)
        assert expanded[:4200] == saved and restored_trace == trace
        assert len(expanded) == 4324 and expanded[4200]['back'] == 'изменено на первой странице'
        print('PASS paginated book preview, edits and exclusions across pages, 4,324 cards')


if __name__ == '__main__':
    with TemporaryDirectory() as source, TemporaryDirectory() as target, sync_playwright() as pw:
        run(pw, Path(source), Path(target))
