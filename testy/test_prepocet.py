"""Ověří přepočet proti napodobenému Firestore. Spuštění: python testy/test_prepocet.py"""
import collections, http.server, json, os, pathlib, random, shutil, subprocess, sys, tempfile, threading
K = pathlib.Path(__file__).resolve().parent.parent
text = (K / 'data/suroviny.js').read_text(encoding='utf-8')
IDS = [s['id'] for s in json.loads(text[text.index('= [') + 2:text.rindex(']') + 1])]
R = random.Random(1)
listky = [{i: 1 for k, i in enumerate(IDS) if R.random() < (k + 1) / 70} for _ in range(500)]
spravne = collections.Counter((i, h) for l in listky for i, h in l.items())
stav = {'vypadky': 5, 'rozbite': False}
class S(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):   # GitHub vydává potvrzení totožnosti
        assert self.headers['authorization'] == 'Bearer R' and 'audience=https%3A%2F%2Fiam.googleapis.com%2Fprojects%2F1%2Fx' in self.path, self.path
        d = b'{"value": "GH"}'
        self.send_response(200); self.send_header('content-length', str(len(d))); self.end_headers(); self.wfile.write(d)
    def do_POST(self):
        telo = self.rfile.read(int(self.headers['content-length']))
        kod = 200
        if self.path == '/v1/token':
            d = json.loads(telo); assert d['subjectToken'] == 'GH' and d['audience'] == '//iam.googleapis.com/projects/1/x', d
            o = {'access_token': 'T'}
        elif stav['rozbite']: kod, o = 403, {}
        elif stav['vypadky'] > 0: stav['vypadky'] -= 1; kod, o = 503, {}
        else:
            assert self.headers['authorization'] == 'Bearer T'
            q = json.loads(telo)['structuredAggregationQuery']['structuredQuery']
            assert q['from'] == [{'collectionId': 'listky'}]
            if 'where' not in q: n = len(listky)
            else:
                f = q['where']['fieldFilter']
                n = sum(l.get(f['field']['fieldPath'][2:]) == int(f['value']['integerValue']) for l in listky)
            o = [{'result': {'aggregateFields': {'n': {'integerValue': str(n)}}}}]
        d = json.dumps(o).encode()
        self.send_response(kod); self.send_header('content-length', str(len(d))); self.end_headers(); self.wfile.write(d)
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), S)
threading.Thread(target=srv.serve_forever, daemon=True).start()
with tempfile.TemporaryDirectory() as d:
    d = pathlib.Path(d)
    for x in ('data', 'nastroje'): shutil.copytree(K / x, d / x)
    u = f'http://127.0.0.1:{srv.server_port}'
    env = {**os.environ, 'FIRESTORE_URL': u, 'STS_URL': u, 'PYTHONIOENCODING': 'utf-8', 'PROJEKT': 'test',
           'POSKYTOVATEL': 'projects/1/x', 'ACTIONS_ID_TOKEN_REQUEST_URL': u + '/gh?v=1', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN': 'R'}
    spust = lambda: subprocess.run([sys.executable, str(d / 'nastroje/prepocet.py')], env=env, capture_output=True, text=True, encoding='utf-8')
    precti = lambda t: json.loads(t[t.index('= {') + 2:t.rindex(';')])
    vsechny, listky, puvodni = listky, listky[:19], precti((d / 'data/vysledky.js').read_text(encoding='utf-8'))
    r = spust(); assert r.returncode == 0, r.stderr
    assert precti((d / 'data/vysledky.js').read_text(encoding='utf-8')) == puvodni | {'skutecnych': 19}
    print('OK pod 20 lístků zůstanou zkušební čísla'); listky = vsechny; stav['vypadky'] = 5
    r = spust(); assert r.returncode == 0, r.stderr
    t = (d / 'data/vysledky.js').read_text(encoding='utf-8')
    v = precti(t)
    assert v['listku'] == 500 and v['zkusebni'] is False
    assert v['hlasy'] == {i: spravne[i, 1] for i in IDS}
    trojka = sorted(IDS, key=lambda i: abs(spravne[i, 1] - 250))[:3]
    assert v['trojka'] == trojka, v['trojka']
    print('OK součty sedí i po pěti dočasných výpadcích:', r.stdout.strip())
    stav['rozbite'] = True
    r = spust(); assert r.returncode != 0 and (d / 'data/vysledky.js').read_text(encoding='utf-8') == t
    print('OK při chybě zůstanou předchozí výsledky')
