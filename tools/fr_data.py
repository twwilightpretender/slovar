"""Shared deterministic French package serialization."""
import gzip
import hashlib
import json
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / 'public/fr'


def verify(path, expected):
    with path.open('rb') as source:
        digest = hashlib.file_digest(source, 'sha256').hexdigest()
    if digest != expected:
        raise ValueError(f'Unexpected SHA-256 for {path.name}: {digest}')


def write_parts(parts):
    manifest_path = OUT / 'manifest.json'
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    for name, payload in parts.items():
        data = json.dumps(payload, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()
        if name.endswith('.gz'):
            data = gzip.compress(data, compresslevel=9, mtime=0)
        (OUT / name).write_bytes(data)
        manifest[name] = hashlib.sha256(data).hexdigest()
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding='utf-8')
