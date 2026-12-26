"""Audit the 0.4.3 edition against the exact 0.4.2 release, offline."""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path

root = Path(__file__).resolve().parents[2] / 'src/editions'
base_digest = '92fd97dd8fc773bec19391f7b766b8ec7b5428e46e9795bc3e455c81b701f7de'
reviewed_digest = '15e59f3b52e18436b5c6db727ae24c532f2eb915e7e32c676b9d379f9727236d'


def reviewed_catalogue():
    # Keep this report specific to 0.4.3 (43d8f34) even after later reviews.
    # The first hundred lessons were unchanged from 0.4.3 through 0.8.6.
    works = json.loads((root / 'catalogue.json').read_bytes())[:100]
    fields = json.loads(Path(__file__).with_name('pre-rc.json').read_bytes())
    revisions = json.loads((root / 'revisions-09.json').read_bytes())
    for work in works:
        work.update(fields.get(work['id'], {}))
        for revision in revisions:
            if revision.get('edition') != '1.0-rc' or revision['title'] != work['title']:
                continue
            card = next(c for c in work['lesson']['cards'] if c['front'] == revision['front'])
            if card['back'] != revision['current']+'\n\n'+revision['quote']:
                raise ValueError('Unexpected RC correction in '+work['id'])
            card['back'] = revision['previous']+'\n\n'+revision['quote']
    raw = (json.dumps(works, ensure_ascii=False, indent=2)+'\n').encode()
    if sha256(raw).hexdigest() != reviewed_digest:
        raise ValueError('Cannot reproduce the 0.4.3 catalogue')
    return works


def compare(previous):
    if sha256(previous.read_bytes()).hexdigest() != base_digest:
        raise ValueError('Expected the original 0.4.2 catalogue, commit 6a8199c')
    old = json.loads(previous.read_bytes())
    new = reviewed_catalogue()
    rows, revisions, changes = [], [], []
    labels = {'translation': 'перевод', 'question': 'вопрос', 'answer': 'ответ', 'focus': 'выражение'}
    totals = dict.fromkeys(labels, 0)
    for book, amended in zip(old, new, strict=True):
        ident = book['id']
        fixed = {k for k in book if k not in {*labels, 'lesson'}}
        if set(book) != set(amended) or any(book[k] != amended[k] for k in fixed):
            raise ValueError('Unexpected change to text or source metadata in '+ident)
        if book['lesson']['title'] != amended['lesson']['title'] or len(amended['lesson']['cards']) != 10:
            raise ValueError('Lesson identity changed for '+ident)
        fields, words = [], []
        for field in labels:
            if book[field] != amended[field]:
                totals[field] += 1
                fields.append(labels[field])
        for before, after in zip(book['lesson']['cards'], amended['lesson']['cards'], strict=True):
            meaning, quote = before['back'].split('\n\n')
            corrected, example = after['back'].split('\n\n')
            if quote != example or any(before[k] != after[k] for k in ('language', 'front')):
                raise ValueError('Changed quotation or term in '+ident)
            if meaning == corrected:
                continue
            word = before['front']
            words.append(word)
            changes.append(f"| {ident} | {word} | {meaning} | {corrected} |")
            revisions.append(dict(title=book['lesson']['title'], language=before['language'],
                                  front=word, quote=quote, previous=meaning, current=corrected))
        rows.append(f"| {ident} | {book['title']} | {', '.join(fields) or '—'} | {', '.join(words) or '—'} |")
    return revisions, totals, rows, changes


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('previous', type=Path)
    parser.add_argument('--write', action='store_true', help='Regenerate the compatibility table')
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    revisions, counts, rows, changes = compare(args.previous)
    table = root / 'revisions-043.json'
    payload = (json.dumps(revisions, ensure_ascii=False, indent=2)+'\n').encode()
    if args.write:
        table.write_bytes(payload)
    elif table.read_bytes() != payload:
        raise ValueError('Edition corrections and compatibility table do not match')
    if args.report:
        report = [
            '# Platinum Readers · Редактура 0.4.3',
            '',
            'Сверены 100 текстов на трёх языках, 100 переводов, вопросы, ответы и 1 000 карточек. '
            'Все оригиналы, названия, идентификаторы, лицевые стороны и дословные цитаты совпадают с 0.4.2. '
            'Включены 30 классических произведений и 70 учебных миниатюр.',
            '',
            f"Уточнены переводы в {counts['translation']} произведениях. Обновлены вопросы в {counts['question']} уроках, "
            f"примеры ответов в {counts['answer']}, опорные выражения в {counts['focus']}. "
            f"Изменены толкования в {len(revisions)} карточках. Прочерк означает, что в этом столбце правок нет.",
            '',
            'Редактуру выполнил ИИ. Сверка содержания и текстов с предыдущей версией воспроизводима. '
            'Точность перевода и уровень сложности не подтверждены независимым преподавателем.',
            '',
            '## Что изменилось для читателя',
            '',
            '- В басне о Зайце и Черепахе challenge в реплике Зайца означает действие. '
            'В ответе Черепахи это уже существительное. В карточке разобраны обе формы.',
            '- В миниатюре Жюля Ренара La sauterelle герой в тексте и вопросе везде называется кузнечиком. '
            'Во французском названии семимильных сапог уточнена старинная мера длины.',
            '- В Das dritte Glas числительное drei означает «три» в сочетании с Gläser и «трое» в финале.',
            '- В новых миниатюрах опорное выражение выбиралось по смыслу. В мобильной библиотеке '
            'вместе с примером ответа открывается перевод этого выражения.',
            '',
            '## Совместимость с 0.4.2',
            '',
            'При повторном добавлении того же урока программа узнаёт прежние толкования по точному совпадению '
            'названия набора, языка, лицевой стороны, старого ответа и цитаты. У уже сохранённых карточек '
            'сохраняются прежний текст и индивидуальное расписание. Для новой карточки используется исправленный вариант. '
            'Личные формулировки остаются отдельными. Изменённый русский перевод при первом повторном открытии '
            'сохраняется в библиотеке отдельным документом. Старые тексты и заметки остаются доступны на полке.',
            '',
            '## Изменения по урокам',
            '',
            '| Код | Название | Изменённые части | Карточки с правками |',
            '| --- | --- | --- | --- |',
            *rows,
            '',
            '## Было и стало в карточках',
            '',
            '| Код | Выражение | 0.4.2 | 0.4.3 |',
            '| --- | --- | --- | --- |',
            *changes,
            '',
            '## Повторная сверка',
            '',
            'Порядок запуска и проверки переноса описан в tools/editions/README.md в исходниках. '
            'Контрольные суммы SHA-256 относятся к src/editions/catalogue.json.',
            '',
            f'- 0.4.2 (6a8199c) `{base_digest}`',
            f'- 0.4.3 `{reviewed_digest}`',
            ''
        ]
        args.report.write_text('\n'.join(report), encoding='utf-8')
    print(f'Checked 100 texts, 1000 cards, preserved all quotations. {len(revisions)} revised glosses.', counts)


if __name__ == '__main__':
    main()
