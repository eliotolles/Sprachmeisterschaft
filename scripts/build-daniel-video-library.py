#!/usr/bin/env python3
"""Normalize verified EN/DE/ZH video datasets into lazy-loaded level files."""
import json, re, sys
from collections import Counter, defaultdict
from pathlib import Path

src = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / 'workspace/goals/h-c-anh-trung-c-i-l-m/hidden_files/video-library'
out = Path(__file__).resolve().parents[1] / 'public/daniel-polyglot/data/videos'
out.mkdir(parents=True, exist_ok=True)

def load(name):
    data = json.loads((src / name).read_text())
    return data if isinstance(data, list) else data.get('videos', [])

videos = load('en-videos.json') + load('de-videos.json') + load('de-videos-extra.json') + load('zh-videos.json')
id_re = re.compile(r'^[A-Za-z0-9_-]{11}$')
seen = set()
normalized = []
for v in videos:
    v = dict(v)
    if v['id'] in seen:
        raise SystemExit(f"duplicate video id {v['id']}")
    seen.add(v['id'])
    if v['lang'] == 'zh' and isinstance(v.get('level'), int):
        v['level'] = f"HSK{v['level']}"
    companion = []
    related = []
    for item in v.get('companion') or []:
        if isinstance(item, str) and id_re.match(item):
            related.append(item)
        elif isinstance(item, dict):
            hanzi = item.get('hanzi') or item.get('term') or ''
            pinyin = item.get('pinyin') or item.get('reading') or ''
            vi = item.get('vi') or item.get('meaning') or ''
            companion.append(' '.join(x for x in [hanzi, f'({pinyin})' if pinyin else '', f'— {vi}' if vi else ''] if x).strip())
        elif isinstance(item, str) and item.strip():
            companion.append(item.strip())
    v['companion'] = companion
    if related:
        v['relatedVideoIds'] = related
    cues = []
    for cue in v.get('cues') or []:
        if isinstance(cue, dict):
            t = cue.get('t', cue.get('startSec', cue.get('start')))
            text = cue.get('text') or cue.get('label') or cue.get('title') or ''
            if isinstance(t, (int, float)) and text:
                cues.append({'t': int(t), 'text': text})
    v['cues'] = cues
    if str(v.get('embedStatus', '')).lower() in {'oembed_ok', 'verified', 'embeddable', 'verified_oembed'}:
        v['embedStatus'] = 'verified_oembed'
    v.setdefault('kind', 'main')
    v['speechRate'] = v.get('speechRate') or 'unknown'
    v['captionLanguages'] = v.get('captionLanguages') or []
    normalized.append(v)

# Backfill reciprocal related-video links for German topic pairs.
by_id = {v['id']: v for v in normalized}
for v in normalized:
    for rel in v.get('relatedVideoIds', []):
        if rel in by_id:
            other = by_id[rel]
            other.setdefault('relatedVideoIds', [])
            if v['id'] not in other['relatedVideoIds']:
                other['relatedVideoIds'].append(v['id'])

levels = defaultdict(list)
for v in normalized:
    levels[(v['lang'], v['level'])].append(v)

manifest = {
    'version': 2,
    'generatedAt': '2027-01-03',
    'total': len(normalized),
    'mainTotal': sum(1 for v in normalized if v.get('kind') != 'short'),
    'shortTotal': sum(1 for v in normalized if v.get('kind') == 'short'),
    'counts': dict(Counter(v['lang'] for v in normalized)),
    'levels': {},
    'index': {},
    'note': 'Embed status verified via YouTube oEmbed at checkedAt/embedCheckedAt. Caption/duration/speech-rate are unknown unless metadata proved them; no transcript scraping.',
}
for (lang, level), items in sorted(levels.items()):
    items.sort(key=lambda v: (v.get('topicIndex', 999), 0 if v.get('kind') != 'short' else 1, v['title'].lower()))
    filename = f"{lang}-{level.lower()}.json"
    (out / filename).write_text(json.dumps({'lang': lang, 'level': level, 'videos': items}, ensure_ascii=False, separators=(',', ':')))
    manifest['levels'].setdefault(lang, {})[level] = {'count': len(items), 'file': filename}
    for v in items:
        manifest['index'][v['id']] = [lang, level]

(out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
print(json.dumps({'total': manifest['total'], 'mainTotal': manifest['mainTotal'], 'shortTotal': manifest['shortTotal'], 'counts': manifest['counts']}, ensure_ascii=False))
