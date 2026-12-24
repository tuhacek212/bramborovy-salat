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
    def do_POST(self):
        telo = self.rfile.read(int(self.headers['content-length']))
        kod = 200
        if self.path == '/token': o = {'access_token': 'T'}
        elif stav['rozbite']: kod, o = 403, {}
        elif stav['vypadky'] > 0: stav['vypadky'] -= 1; kod, o = 503, {}
        else:
            assert self.headers['authorization'] == 'Bearer T'
            q = json.loads(telo)['structuredAggregationQuery']['structuredQuery']
            if q['from'][0]['collectionId'] == 'karantena': n = 7
            elif 'where' not in q: n = len(listky)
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
    klic = subprocess.run(['openssl', 'genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048'], capture_output=True, text=True, check=True).stdout
    u = f'http://127.0.0.1:{srv.server_port}'
    env = {**os.environ, 'FIRESTORE_URL': u, 'TOKEN_URL': u + '/token', 'PYTHONIOENCODING': 'utf-8',
           'GOOGLE_UCET': json.dumps({'client_email': 'a@b', 'project_id': 'test', 'private_key': klic})}
    spust = lambda: subprocess.run([sys.executable, str(d / 'nastroje/prepocet.py')], env=env, capture_output=True, text=True, encoding='utf-8')
    r = spust(); assert r.returncode == 0, r.stderr
    t = (d / 'data/vysledky.js').read_text(encoding='utf-8')
    v = json.loads(t[t.index('= ') + 2:t.rindex(';')])
    assert v['listku'] == 500 and v['zkusebni'] is False
    assert v['hlasy'] == {i: spravne[i, 1] for i in IDS}
    trojka = sorted(IDS, key=lambda i: abs(spravne[i, 1] - 250))[:3]
    assert v['trojka'] == trojka, v['trojka']
    print('OK součty sedí i po pěti dočasných výpadcích:', r.stdout.strip())
    stav['rozbite'] = True
    r = spust(); assert r.returncode != 0 and (d / 'data/vysledky.js').read_text(encoding='utf-8') == t
    print('OK při chybě zůstanou předchozí výsledky')
