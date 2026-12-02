"""Build browser-readable French resources from the fixed Morphalou 3.1 CSV ZIP."""
import csv, gzip, hashlib, io, json, pathlib, sys, unicodedata, zipfile

archive = pathlib.Path(sys.argv[1])
out = pathlib.Path(__file__).resolve().parents[1] / "public/fr"
out.mkdir(exist_ok=True, parents=True)
if hashlib.sha256(archive.read_bytes()).hexdigest() != "4fc815cbf17aecdf1b47f6bbc263489a460fd8d11ae17e6b522336c72bd0e333":
    raise ValueError("Unexpected Morphalou archive")
def fold(text):
    return "".join(c for c in unicodedata.normalize("NFD", text.lower().replace("’", "'")) if not unicodedata.combining(c))
def bucket(text):
    n = 0
    for ch in text:
        n = (31*n + ord(ch)) % 64
    return n

entries = [{} for _ in range(64)]
index = [{} for _ in range(64)]
forms = 0
with zipfile.ZipFile(archive) as z:
    out.joinpath("LICENSE.txt").write_bytes(z.read(next(n for n in z.namelist() if n.endswith("licenceLGPLLR.txt"))))
    with z.open(next(n for n in z.namelist() if n.endswith(".csv"))) as raw:
        rows = csv.reader(io.TextIOWrapper(raw, encoding="utf-8"), delimiter=";")
        for row in rows:
            if len(row) < 18 or not row[10].isdigit(): continue
            if row[0]:
                lemma = row[:9]
                key = int(lemma[1])
                entries[key % 64][key] = [lemma, []]
            form = row[9:18]
            entries[key % 64][key][1].append(form)
            forms += 1
            for spelling in sorted({lemma[0], form[0]}):
                term = fold(spelling)
                ids = index[bucket(term)].setdefault(term, [])
                if key not in ids: ids.append(key)
manifest = {}
for prefix, groups in [('forms', index), ('entries', entries)]:
    for n, data in enumerate(groups):
        name = f'{prefix}-{n}.gz'
        encoded = gzip.compress(json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode(), compresslevel=6, mtime=0)
        # RFC 1952 FCOMMENT. Retain the notice even when a shard is copied separately.
        notice = b"ATILF / ORTOLANG, Morphalou 3.1, LGPL-LR. Modified 2026-12-02: converted to indexed JSON for Slovar. See LICENSE.txt."
        encoded = encoded[:3] + bytes([encoded[3] | 16]) + encoded[4:10] + notice + b"\0" + encoded[10:]
        out.joinpath(name).write_bytes(encoded)
        manifest[name] = hashlib.sha256(encoded).hexdigest()
out.joinpath("manifest.json").write_text(json.dumps(manifest, indent=2),encoding='utf8')
print(sum(map(len,entries)),forms,sum(map(len,index)),sum(p.stat().st_size for p in out.glob('*.gz')))
