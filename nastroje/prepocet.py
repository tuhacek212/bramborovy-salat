"""Sečte lístky ve Firestore a přepíše data/vysledky.js. Jen standardní knihovna a openssl.
Prostředí: GOOGLE_UCET (JSON servisního účtu, stačí role Cloud Datastore Viewer)."""
import base64, datetime, json, os, pathlib, re, subprocess, sys, tempfile, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

KOREN = pathlib.Path(__file__).resolve().parent.parent
FIRESTORE = os.environ.get('FIRESTORE_URL', 'https://firestore.googleapis.com')
TOKEN_URL = os.environ.get('TOKEN_URL', 'https://oauth2.googleapis.com/token')


def seznam_id():
    text = (KOREN / 'data/suroviny.js').read_text(encoding='utf-8')
    ids = [s['id'] for s in json.loads(text[text.index('= [') + 2:text.rindex(']') + 1])]
    if len(ids) != len(set(ids)) or not all(re.fullmatch(r'[a-z]+', i) for i in ids):
        sys.exit('Neplatné nebo opakované id v suroviny.js')
    return ids


def posli(url, data, hlavicky):
    for pokus in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data, hlavicky), timeout=70) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or pokus == 3:
                raise
        except (urllib.error.URLError, TimeoutError):
            if pokus == 3:
                raise
        time.sleep(2 ** pokus)


def pristup(ucet):
    b = lambda x: base64.urlsafe_b64encode(x).rstrip(b'=')
    ted = int(time.time())
    obsah = b'.'.join(b(json.dumps(x).encode()) for x in ({'alg': 'RS256', 'typ': 'JWT'}, {
        'iss': ucet['client_email'], 'scope': 'https://www.googleapis.com/auth/datastore',
        'aud': 'https://oauth2.googleapis.com/token', 'iat': ted, 'exp': ted + 3600}))
    with tempfile.TemporaryDirectory() as d:
        klic = pathlib.Path(d) / 'klic.pem'
        klic.touch(mode=0o600)
        klic.write_text(ucet['private_key'])
        podpis = subprocess.run(['openssl', 'dgst', '-sha256', '-sign', str(klic)], input=obsah, capture_output=True, check=True).stdout
    telo = urllib.parse.urlencode({'grant_type': 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion': (obsah + b'.' + b(podpis)).decode()})
    return posli(TOKEN_URL, telo.encode(), {'content-type': 'application/x-www-form-urlencoded'})['access_token']


def main():
    ucet = json.loads(os.environ['GOOGLE_UCET'])
    hlavicky = {'authorization': 'Bearer ' + pristup(ucet), 'content-type': 'application/json'}
    url = f"{FIRESTORE}/v1/projects/{ucet['project_id']}/databases/(default)/documents:runAggregationQuery"

    def pocet(kolekce, surovina=None):
        dotaz = {'from': [{'collectionId': kolekce}]}
        if surovina:
            dotaz['where'] = {'fieldFilter': {'field': {'fieldPath': 'v.' + surovina}, 'op': 'EQUAL', 'value': {'integerValue': '1'}}}
        d = posli(url, json.dumps({'structuredAggregationQuery': {'structuredQuery': dotaz, 'aggregations': [{'alias': 'n', 'count': {}}]}}).encode(), hlavicky)
        return int(d[0]['result']['aggregateFields']['n']['integerValue'])

    ids = seznam_id()
    with ThreadPoolExecutor(8) as p:
        hlasy = dict(zip(ids, p.map(lambda i: pocet('listky', i), ids)))
        celkem, karantena = p.map(pocet, ('listky', 'karantena'))
    # Největší hádky: suroviny, které má v receptu nejblíž polovině lidí.
    trojka = sorted(ids, key=lambda i: abs(hlasy[i] - celkem / 2))[:3]
    vysledek = {
        'zkusebni': False, 'aktualizovano': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
        'listku': celkem, 'trojka': trojka, 'hlasy': hlasy}
    # Zapisuje se až úplně nakonec: když cokoli selže, zůstanou na webu předchozí výsledky.
    (KOREN / 'data/vysledky.js').write_text('// hlasy: v kolika receptech surovina je\nwindow.VYSLEDKY = ' + json.dumps(vysledek) + ';\n', encoding='utf-8')
    print(f'Lístků: {celkem}, v karanténě: {karantena}')
    if karantena > 100 and karantena > celkem * .1:
        print('::warning::V karanténě je přes 10 % lístků. Zkontroluj, jestli nejde o mobilní operátory.')


if __name__ == '__main__':
    main()
