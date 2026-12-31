# Writes scans/list.json: every MRI dataset on OpenNeuro with a licence that lets anybody use it.
#   python3 scripts/list-scans.py
# Each line is [number, name, people, licence]. The page asks OpenNeuro for the files when you pick one.
import json, pathlib, re, urllib.request

OPEN = [(r'^(CC-?0|CCO$|Creative Commons Zero|https?://creativecommons.org/publicdomain/zero)', 'CC0'), (r'PDDL|Public Domain Dedication', 'PDDL')]
QUERY = '''query($after: String) { datasets(first: 100, modality: "MRI", after: $after) { pageInfo { hasNextPage endCursor }
  edges { node { id latestSnapshot { description { Name License } summary { subjects } } } } } }'''


def ask(after):
    body = json.dumps({'query': QUERY, 'variables': {'after': after}}).encode()
    request = urllib.request.Request('https://openneuro.org/crn/graphql', body, {'content-type': 'application/json'})
    with urllib.request.urlopen(request, timeout=60) as r: return json.load(r)['data']['datasets']


rows, left_out, after = [], 0, None
while True:
    page = ask(after)
    for edge in page['edges']:
        shot = ((edge or {}).get('node') or {}).get('latestSnapshot') or {}
        about = shot.get('description') or {}
        people = len((shot.get('summary') or {}).get('subjects') or [])
        licence = next((name for rule, name in OPEN if re.search(rule, (about.get('License') or '').strip(), re.I)), None)
        name = ' '.join((about.get('Name') or '').split())
        if licence and people and name: rows.append([edge['node']['id'], name[:140], people, licence])
        else: left_out += 1
    if not page['pageInfo']['hasNextPage']: break
    after = page['pageInfo']['endCursor']
rows.sort(key=lambda r: r[1].lower())
path = pathlib.Path(__file__).resolve().parent.parent / 'scans/list.json'
path.write_text('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False) for r in rows) + '\n]\n')
print(len(rows), 'datasets,', sum(r[2] for r in rows), 'people,', left_out, 'left out,', path.stat().st_size // 1000, 'KB')
