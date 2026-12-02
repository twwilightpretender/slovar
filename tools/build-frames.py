"""Extract attested auxiliary flags from Grammalecte 7.7 (MPL-2.0)."""
import gzip, hashlib, json, pathlib, sys, zipfile
p = pathlib.Path(sys.argv[1])
if hashlib.sha256(p.read_bytes()).hexdigest() != 'bdccf2065e252010253171000a38de84581407896b6bc60aca7d4d69dab7e4d2'.lower():
    # Compute against the complete release digest rather than a version label.
    raise ValueError("Unexpected Grammalecte archive")
out = pathlib.Path(__file__).resolve().parents[1] / 'public/fr'
tags = {}
with zipfile.ZipFile(p) as z:
    out.joinpath('Grammalecte-NOTICE.txt').write_bytes(z.read('README_lexique.txt'))
    for raw in z.open('lexique-grammalecte-fr-v7.7.txt'):
        r = raw.decode().split('\t')
        if len(r)<5 or r[2]!=r[3] or not r[4].endswith(' infi'): continue
        tag = r[4].split()[0]
        if tag.startswith('v') and len(tag)==10:
            tags.setdefault(r[3],set()).add(tag)
data=json.dumps({k:sorted(v) for k,v in tags.items()},sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()
out.joinpath('frames.json').write_bytes(data)
print(len(tags))

manifest_path = out / 'manifest.json'
manifest = json.loads(manifest_path.read_text())
manifest['frames.json'] = hashlib.sha256(data).hexdigest()
manifest_path.write_text(json.dumps(manifest, indent=2), encoding='utf8')
