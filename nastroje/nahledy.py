"""Vyrobí náhledy pro sociální sítě: obrazky/nahled.png a stránku s náhledem pro každý typ salátu.
Spustit po změně názvů v data/salaty.js nebo vzhledu mísy: python nastroje/nahledy.py (potřebuje Chrome)."""
import functools, html, http.server, json, os, pathlib, re, shutil, subprocess, tempfile, threading, time, unicodedata
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote, unquote

K = pathlib.Path(__file__).resolve().parent.parent
WEB = 'https://bramborovejsalat.cz/'
CHROME = next(c for c in (os.environ.get('CHROME'), r'C:\Program Files\Google\Chrome\Application\chrome.exe', shutil.which('google-chrome'), shutil.which('chromium')) if c and pathlib.Path(c).exists())
STRANKA = '''<!DOCTYPE html>
<html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="robots" content="noindex">
<title>{titul}</title>
<meta property="og:type" content="website"><meta property="og:site_name" content="bramborovejsalat.cz"><meta property="og:locale" content="cs_CZ">
<meta property="og:title" content="{titul}">
<meta property="og:description" content="A co do něj dáváš ty? Slož si svůj a uvidíme, jestli spolu vydržíme u jednoho stolu.">
<meta property="og:image" content="{web}salat/{slug}/nahled.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<script src="/salat/otevri.js"></script></head>
<body><a href="/">Otevřít bramborovejsalat.cz</a></body></html>
'''


class Ticho(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


def slug(nazev):   # musí vyjít stejně jako norm() v app.js
    t = ''.join(z for z in unicodedata.normalize('NFD', nazev.lower()) if not unicodedata.combining(z))
    return '-'.join(re.sub('[^a-z ]', ' ', t).split())


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Ticho, directory=str(K)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
ADRESA = f'http://127.0.0.1:{srv.server_port}/nastroje/nahled.html'


def chrome(dotaz, *prepinace, soubor=None):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profil:
        vystup = subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--user-data-dir=' + profil, '--window-size=1200,630',
                                 '--virtual-time-budget=5000', *prepinace, ADRESA + dotaz], capture_output=True, text=True, encoding='utf-8', timeout=90).stdout
        # Na Windows Chrome někdy skončí dřív, než obrázek dopíše. Celé PNG končí značkou IEND.
        for _ in range(100):
            if not soubor or soubor.exists() and b'IEND' in soubor.read_bytes()[-12:]:
                return vystup
            time.sleep(.2)
        raise TimeoutError(dotaz)


def vyfot(dotaz, kam):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        obr = pathlib.Path(d).resolve() / 'n.png'
        for pokus in range(3):
            try:
                chrome(dotaz, f'--screenshot={obr}', soubor=obr)
                if obr.stat().st_size < 60000: raise TimeoutError('chybí mísa: ' + dotaz)   # stránka se nestihla načíst
                break
            except TimeoutError:
                if pokus == 2: raise
        shutil.copyfile(obr, kam)


typy = json.loads(unquote(re.search('TYPY(.*?)KONEC</pre>', chrome('?seznam', '--dump-dom'))[1]))
shutil.rmtree(K / 'salat', ignore_errors=True)


def vyrob(typ):
    nazev, s = typ
    d = K / 'salat' / slug(nazev)
    d.mkdir(parents=True)
    vyfot(f'?nazev={quote(nazev)}&s={s}', d / 'nahled.png')
    (d / 'index.html').write_text(STRANKA.format(titul=html.escape('Můj bramborovej salát: ' + nazev), web=WEB, slug=d.name), encoding='utf-8')


with ThreadPoolExecutor(4) as p:
    list(p.map(vyrob, typy))
vyfot('', K / 'obrazky/nahled.png')
(K / 'salat/otevri.js').write_text("// Člověka pošle na web i se salátem z odkazu. Roboti sítí si mezitím přečetli náhled.\nlocation.replace('/' + location.search);\n", encoding='utf-8')
(K / 'data/nahledy.js').write_text('// Vyrábí nastroje/nahledy.py. Typy salátů, které mají vlastní náhled pro sítě.\nwindow.NAHLEDY = ' + json.dumps([slug(n) for n, _ in typy]) + ';\n', encoding='utf-8')
print(len(typy), 'typů hotovo')
