"""Count basic dependency-linked lemma pairs from UD French GSD r2.18."""
from collections import Counter, defaultdict
from pathlib import Path
import sys
import unicodedata
from fr_data import OUT, verify, write_parts

SOURCE = 'https://universaldependencies.org/treebanks/fr_gsd/'
RELEASE = 'https://github.com/UniversalDependencies/UD_French-GSD/tree/r2.18'
LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/'
CHECKSUMS = {
    'fr_gsd-ud-train.conllu': '4b9a87b1b7e6e7003219df1d3ccca87ffaca0f00a6055b12b1857df5373589d2',
    'fr_gsd-ud-dev.conllu': '9221e5084cc6a1b1540671cfbd2fc0456efc223b2fe8dd2146c2bad921be02d4',
    'fr_gsd-ud-test.conllu': 'eee5a599b429658b6ee8582fae9993eb07161247fc64bad57d16b2050ed4eb1a',
    'README.md': 'd1a541bb6790fc3d02ed70a281bd4320593b98b8b06ed71371004c98bd74e37d',
    'LICENSE.txt': '899b1804a12ebc090b96339614eede1b64b686721b650a71430b55b5235f7f79',
}
NOTICE = ('Universal Dependencies contributors, UD French GSD r2.18. CC BY-SA 4.0. '
          'Modified 2026-12-03 for Slovar: selected basic dependencies, normalized lexical lemma '
          'keys, counted token links, and indexed one original example per pair.')
LEXICAL = {'NOUN', 'VERB', 'ADJ', 'ADV'}


def sentences(path):
    comments, tokens = {}, {}
    with path.open(encoding='utf-8') as source:
        for line in source:
            line = line.rstrip('\r\n')
            if not line:
                if tokens:
                    yield comments['sent_id'], comments['text'], tokens
                comments, tokens = {}, {}
            elif line.startswith('# '):
                key, sep, value = line[2:].partition(' = ')
                if sep:
                    comments[key] = value
            elif line:
                fields = line.split('\t')
                if fields[0].isdigit():
                    tokens[int(fields[0])] = fields
    if tokens:
        yield comments['sent_id'], comments['text'], tokens


def lemma(word):
    return unicodedata.normalize('NFC', word.lower().replace('’', "'"))


def edges(tokens):
    children = defaultdict(list)
    fixed_heads = set()
    for token_id, token in tokens.items():
        governor = int(token[6])
        children[governor].append(token_id)
        if token[7] == 'fixed':
            fixed_heads.add(governor)
    for token_id, token in tokens.items():
        governor = int(token[6])
        parent = tokens.get(governor)
        # A fixed expression's head lemma may be a function word standing in
        # for the whole expression (e.g. lors in lors de).
        if parent is None or token_id in fixed_heads or governor in fixed_heads:
            continue
        head, head_pos = lemma(parent[2]), parent[3]
        dependent, dep_pos = lemma(token[2]), token[3]
        if head_pos not in LEXICAL or dep_pos not in LEXICAL or '_' in (head, dependent):
            continue
        if not any(map(str.isalpha, head)) or not any(map(str.isalpha, dependent)):
            continue
        relation, _, subtype = token[7].partition(':')
        prep = ''
        if (head_pos, relation, dep_pos) == ('VERB', 'obj', 'NOUN'):
            kind = 'obj'
        elif (head_pos, relation, dep_pos) == ('NOUN', 'amod', 'ADJ'):
            kind = 'amod'
        elif relation == 'advmod' and dep_pos == 'ADV' and head_pos in ('VERB', 'ADJ'):
            if dependent in {'ne', 'pas', 'n’', "n'"}:
                continue
            kind = 'adv-' + head_pos.lower()
        elif dep_pos == 'NOUN' and ((head_pos == 'NOUN' and relation == 'nmod') or
              (head_pos in ('VERB', 'ADJ') and relation in ('obl', 'iobj') and subtype != 'agent')):
            cases = [idx for idx in children[token_id] if tokens[idx][7] == 'case' and tokens[idx][3] == 'ADP']
            if len(cases) != 1:
                continue
            case = cases[0]
            phrase = [case, *(idx for idx in children[case] if tokens[idx][7] == 'fixed')]
            prep = ' '.join(lemma(tokens[idx][2]) for idx in sorted(phrase))
            kind = 'nmod' if relation == 'nmod' else head_pos.lower() + '-' + token[7]
        else:
            continue
        yield kind, head_pos + ':' + head, dep_pos + ':' + dependent, prep


def main(folder):
    for name, checksum in CHECKSUMS.items():
        verify(folder / name, checksum)
    counts, examples, originals, split_sizes = Counter(), {}, {}, {}
    splits = ('train', 'dev', 'test')
    for split_id, split in enumerate(splits):
        size = 0
        for sent_id, original, tokens in sentences(folder / f'fr_gsd-ud-{split}.conllu'):
            size += 1
            for edge in edges(tokens):
                counts[edge] += 1
                if edge not in examples:
                    sentence = (split_id, sent_id)
                    examples[edge] = sentence
                    originals[sentence] = original
        split_sizes[split] = size

    sentence_keys = sorted(originals)
    sentence_ids = {key: i for i, key in enumerate(sentence_keys)}
    index = defaultdict(list)
    pairs = []
    for edge, count in sorted(counts.items(), key=lambda item: (-item[1], item[0])):
        kind, head, dependent, prep = edge
        for key in sorted({head, dependent}):
            index[key].append(len(pairs))
        pairs.append([kind, head, dependent, prep, count, sentence_ids[examples[edge]]])
    payload = {
        'notice': NOTICE, 'source': SOURCE, 'release': RELEASE, 'license': LICENSE,
        'sha256': CHECKSUMS, 'splits': splits, 'sentenceCounts': split_sizes,
        'index': index, 'pairs': pairs,
        'examples': [[split, sent_id, originals[split, sent_id]] for split, sent_id in sentence_keys],
    }
    write_parts({'collocations.gz': payload})
    (OUT / 'UD-French-GSD-NOTICE.txt').write_text(
        '\n'.join([NOTICE, SOURCE, RELEASE, LICENSE, '',
                   (folder / 'LICENSE.txt').read_text(encoding='utf-8'),
                   (folder / 'README.md').read_text(encoding='utf-8')]), encoding='utf-8', newline='\n')
    print(split_sizes, f'{len(pairs)} pairs, {sum(counts.values())} links, '
          f'{sum(n >= 2 for n in counts.values())} pairs with at least two links, {len(index)} lemma-POS keys, '
          f'{(OUT / "collocations.gz").stat().st_size} compressed bytes')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
