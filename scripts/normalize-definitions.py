"""Normalize web wordbooks using the local english-vocabulary JSONL files."""
import argparse
import json
import os
import re
import tempfile
from collections import defaultdict
from pathlib import Path

aliases = {'a': 'adj', 'ad': 'adv', 'noun': 'n', '名词': 'n', 'verb': 'v',
           'vb': 'v', 'adverb': 'adv', 'pronoun': 'pron', 'determiner': 'det',
           'conjunction': 'conj', 'interjection': 'interj', 'int': 'interj',
           'numeral': 'num', 'aux v': 'aux', 'modal verb': 'modal'}
tags = set('n v vi vt adj adv prep conj pron abbr art num aux interj det modal neg'.split())


def label(raw):
    if raw == 'noun, uncountable':
        return 'n. [不可数]'
    if raw == 'prep., symbol':
        return 'prep./符号'
    result = []
    for part in re.split(r'[&/,]', raw):
        part = part.strip(' .')
        part = aliases.get(part, part)
        if part in tags:
            part += '.'
        elif part not in ('plural noun', 'comparative adj', 'superlative adj'):
            return ''
        else:
            part = {'plural noun': 'n. pl.', 'comparative adj': 'adj. 比较级',
                    'superlative adj': 'adj. 最高级'}[part]
        if part not in result:
            result.append(part)
    return '/'.join(result)


def key(s):
    return re.sub(r'[\s，,、；;。]', '', s)


def reference(directory):
    index = defaultdict(list)
    for path in sorted(directory.glob('*.jsonl')):
        for line in path.read_text(encoding="utf-8").splitlines():
            row = json.loads(line)
            senses = [(key(t['translation']), label(t.get('type', '')))
                      for t in row['translations']]
            index[row['word'].strip().lower()].append(senses)
    if not index:
        raise ValueError('Missing reference JSONL files')
    return index


phrase = re.compile(r"(?<![a-zA-Z])([A-Za-z][\w'-]*(?: [A-Za-z][\w'-]*)*[!?]?)\s*:+\s*", re.ASCII)
suffix = re.compile(r'\(([^()]+)\)')
abbreviations = '|'.join(sorted(tags | {'int'}, key=lambda tag: (-len(tag), tag)))
pos_pattern = rf'(?:{abbreviations})\.'
prefix = re.compile(rf'^({pos_pattern}(?:/{pos_pattern})*|短语)\s*')
separate = re.compile(rf'(?<=[\u3400-\u9fff；;。，）)])\s*(?={pos_pattern})')
ocr = re.compile(r'(?<=\s)[AIC]?(?:\s*<)(?=[；;，,。\s]|$)|(?<=\s)[AC](?=[；;，,。]|$)')



def prefix_label(token):
    return token if token == '短语' else label(token)


def split_text(text, book):
    if book == 'XDF_CET6_Luan':
        head = re.match(r"^([A-Za-z][\x20-\x39\x3b-\x7e]*?)\s*:+\s*", text)
        if head:
            text = head[1].strip() + '：' + phrase.sub(r'\n\1：', text[head.end():])
        else:
            text = phrase.sub(r'\n\1：', text)
    text = separate.sub('\n', text)
    for row in text.splitlines():
        row = row.strip()
        if not row:
            continue
        if book in ('HongBao_2026', 'CET6_T'):
            start = 0
            for mark in suffix.finditer(row):
                pos = label(mark[1])
                if pos:
                    meaning = row[start:mark.start()].strip(' ,，;；')
                    end = mark.end()
                    # A note after the final label belongs to that same sense.
                    if not any(label(m[1]) for m in suffix.finditer(row, end)):
                        meaning += row[end:]
                        end = len(row)
                    yield pos + ' ' + meaning
                    start = end
            row = row[start:].strip()
        if row:
            first = prefix.match(row)
            if first:
                part = prefix_label(first[1])
                meaning = row[first.end():]
                # Some editions prepend a broad label before a more specific one.
                while repeated := prefix.match(meaning):
                    specific = prefix_label(repeated[1])
                    if specific != part and not (book == 'XDF_CET6_Luan' and
                            part in ('n.', 'n./v.') and specific in ('n./v.', 'n./vi.', 'n./vt.')):
                        break
                    part = specific
                    meaning = meaning[repeated.end():]
                if meaning:
                    yield part + ' ' + meaning
            else:
                yield row



# Reviewed senses for which the reference editions disagree or omit a type.
reviewed = {}
for pos, lemmas in {
    'n.': 'gratitude suicide kiosk frontbench treeline dread curse fore glimpse',
    'adj.': 'radical advisable planetary adventurist',
    'v.': 'exaggerate mourn cease',
    'conj.': 'whilst',
    'adv.': 'nonetheless',
    'n./v.': ('weld chase mention blend shrug disgust command exchange release debate '
              'frown display gaze tow roast boycott twinkle glide revolt slap arrest exile '
              'hug envy blush retail collapse assault')
}.items():
    reviewed.update(dict.fromkeys(lemmas.split(), pos))


def normalize(word, index, book):
    if word['name'] == 'fiance' and word['trans'] == ['n. fiance']:
        word['trans'] = ['n. 未婚夫']
        word.setdefault('example', ['Her fiancé teaches music.', '她的未婚夫教音乐。'])
    original = word['trans']
    refs = index.get(word['name'].strip().lower(), [])
    keys = [key(t) for t in original]
    aligned = [r for r in refs if [k for k, _ in r] == keys]
    rows = []
    for i, text in enumerate(original):
        if book == 'KaoYan_3_T':
            text = ocr.sub('', text).strip()
        possible = ({r[i][1] for r in aligned} if aligned else
                    {pos for r in refs for k, pos in r if k == keys[i]})
        possible.discard('')
        if len(possible) > 1 and possible <= {'v.', 'vt.', 'vi.'}:
            possible = {'v.'}
        if len(possible) == 1 and not prefix.match(text):
            text = possible.pop() + ' ' + text
        elif not prefix.match(text) and (not suffix.search(text) or word['name'] == 'kiosk') and not re.search(r'[:：]', text):
            lemma = word['name'].lower()
            pos = reviewed.get(lemma, '')
            if lemma in ('murder', 'input') and keys == [keys[i], keys[i]]:
                pos = ('v.', 'n.')[i]
            if book == 'XDF_CET6_Luan' and ' ' in lemma and not re.search('[a-zA-Z]', text):
                pos = '短语'
            if pos:
                text = pos + ' ' + text
        rows.extend(split_text(text, book))
    word['trans'] = rows


def normalize_book(words, index, book):
    entries = {}
    removed = {}
    renamed = {}
    for offset, word in enumerate(words):
        original = word['name']
        name = re.sub(r'[；;… ]+$', '', original.strip())
        if name != original:
            renamed[original] = name
            word['name'] = name
        normalize(word, index, book)
        if word.get('example') and word['example'][0].startswith('{') and 'COLLOINEXA' in word['example'][0]:
            word['example'][0] = '; '.join(json.loads(word['example'][0])['COLLOINEXA'])
        for key in ('usphone', 'ukphone'):
            if word.get(key, '').startswith('也作'):
                word.pop(key)
        lemma = name.lower().replace('’', "'")
        if lemma in entries:
            position, entry = entries[lemma]
            removed[offset] = position
            entry['trans'] = list(dict.fromkeys(entry['trans'] + word['trans']))
            for key in ('usphone', 'ukphone', 'example'):
                if not entry.get(key) and word.get(key):
                    entry[key] = word[key]
        else:
            word['trans'] = list(dict.fromkeys(word['trans']))
            entries[lemma] = (len(entries), word)
    return [word for _, word in entries.values()], removed, renamed


def write_atomic(path, text):
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as temp:
        temp.write(text)
    try:
        os.chmod(temp.name, path.stat().st_mode if path.exists() else 0o644)
        os.replace(temp.name, path)
    finally:
        Path(temp.name).unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('reference_dir', type=Path, nargs='?')
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--record-migration', type=Path, help='Record old-to-new indices when merging a pristine catalog')
    args = parser.parse_args()
    if args.check and args.record_migration:
        parser.error('--check cannot write a migration')
    index = reference(args.reference_dir) if args.reference_dir else {}
    migration = {}
    changed = []
    for path in sorted((Path(__file__).resolve().parents[1] / 'web').glob('*.json')):
        before = path.read_text(encoding='utf-8')
        words, removed, renamed = normalize_book(json.loads(before), index, path.stem)
        if removed or renamed:
            migration[path.stem] = {'removed': removed, 'renamed': renamed}
        after = json.dumps(words, ensure_ascii=False, separators=(',', ':'))
        if before == after:
            continue
        changed.append(path.name)
        if not args.check:
            write_atomic(path, after)
    if args.record_migration:
        if not migration:
            parser.error('No catalog changes to record')
        write_atomic(args.record_migration, json.dumps(migration, ensure_ascii=False, indent=2)+'\n')
    if changed:
        print('Changed wordbooks:', ', '.join(changed))
    return int(args.check and bool(changed))


if __name__ == '__main__':
    raise SystemExit(main())
