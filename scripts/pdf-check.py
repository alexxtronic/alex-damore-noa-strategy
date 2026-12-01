"""usage: python3 pdf-check.py <deck.pdf> [expectedPages] [--render 1,3,7 --out dir]

Checks an exported deck PDF: page count, clickable links per page, and any
link that points at localhost (dead for everyone else). With --render it also
writes PNGs of the listed pages (macOS qlmanage) so you can look at them.
Needs: pip install pypdf
"""
import subprocess, sys, os
from pypdf import PdfReader, PdfWriter

args = sys.argv[1:]
render, out = [], '.'
if '--render' in args:
    i = args.index('--render'); render = [int(x) for x in args[i + 1].split(',')]; del args[i:i + 2]
if '--out' in args:
    i = args.index('--out'); out = args[i + 1]; del args[i:i + 2]
path = args[0]
expected = int(args[1]) if len(args) > 1 and args[1] else None

r = PdfReader(path)
print('pages', len(r.pages), '' if expected is None else ('OK' if len(r.pages) == expected else f'EXPECTED {expected}'))
total, dead = 0, []
for n, pg in enumerate(r.pages, 1):
    uris = []
    for a in pg.get('/Annots') or []:
        A = a.get_object().get('/A')
        if A and A.get_object().get('/URI'):
            uris.append(str(A.get_object()['/URI']))
    total += len(uris)
    dead += [(n, u) for u in uris if 'localhost' in u or '127.0.0.1' in u]
    if uris:
        print(f'  p{n}: {len(uris)} links, e.g. {sorted(set(uris))[:3]}')
print('links', total)
for n, u in dead:
    print(f'  DEAD LINK p{n}: {u}')

for n in render:
    os.makedirs(out, exist_ok=True)
    w = PdfWriter(); w.add_page(r.pages[n - 1])
    one = os.path.join(out, f'page-{n}.pdf'); w.write(one)
    subprocess.run(['qlmanage', '-t', '-s', '1200', '-o', out, one], capture_output=True)
    print('rendered', one + '.png')
