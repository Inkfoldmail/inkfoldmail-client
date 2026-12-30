"""Temporary: draws the same region many times, each time in a new page, and lists the pictures that come out."""
import base64, collections, functools, hashlib, http.server, os, shutil, sys, threading, time
from pathlib import Path
from playwright.sync_api import sync_playwright
text = (Path(__file__).parent / 'frame.py').read_text().split('\nif shots: shots.mkdir')[0]
argv, sys.argv = sys.argv, sys.argv[:1]
exec(compile(text, 'frame.py', 'exec'))
out, times, flags = Path(argv[1]), int(argv[2]), argv[3:]
out.mkdir(parents=True, exist_ok=True)
WHERE = DIFFERENCE.replace('let far=0,count=0', 'let far=0,count=0,x0=1/0,y0=1/0,x1=0,y1=0').replace('if(d)count++', 'if(d){const p=i/4,x=p%a.width,y=(p-x)/a.width;count++;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}').replace('return [far,count]\n', 'return [far,count,x0,y0,x1,y1]\n')
HIDE = "async()=>{document.querySelector('#stage').style.display='none';await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))}"
SHOW = HIDE.replace("'none'", "''")
def pressure(page):
    page.evaluate(HIDE)
    page.context.new_cdp_session(page).send('Memory.simulatePressureNotification', {'level': 'critical'})
    page.evaluate(SHOW)
def decode(page):
    page.evaluate(AFRESH)
    page.evaluate('()=>Promise.all([...document.images].map(i=>i.decode()))')
def idle(page):
    page.evaluate(HIDE)
    page.wait_for_timeout(1500)
    page.evaluate(SHOW)
def alone(page):
    page.evaluate("()=>document.querySelectorAll('header img').forEach(i=>i.style.visibility='hidden')")
    pressure(page)
HOW = {'alone': alone, 'now': lambda page: page.evaluate(AFRESH), 'pressure': pressure, 'decode': decode, 'idle': idle}
CASES = [(1000, 800, 'mail', '&theme=dark', 'header'), (1000, 800, 'mail', '', 'header'), (820, 800, 'mail', '', 'header'),
         (360, 780, 'calendar', '&theme=dark', 'nav.bottom'), (360, 780, 'mail', '&theme=dark', '.inbox')]
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=flags)
    origins = [serve(root / 'dist/page', policy)[1], serve(root / 'prototype')[1] + 'index.html']
    pictures = browser.new_page()
    for width, height, view, dark, region in [CASES[int(i)] for i in os.environ.get('CASES', '01234')]:
        seen, moved, began = collections.OrderedDict(), 0, time.monotonic()
        for n in range(times):
            pages = [browser.new_page(viewport={'width': width, 'height': height}, reduced_motion='reduce') for _ in range(2)]
            for page, origin in zip(pages, origins):
                page.clock.set_fixed_time('2026-04-08T12:00:00')
                page.goto(f'{origin}?platform=web&view={view}{dark}')
                ready(page)
            pages[1].evaluate("mail=mail.filter(m=>m.box!=='Drafts');render()")
            if region == '.inbox':
                pages[0].wait_for_selector('.mails .row')
                act(pages[0], CLIENT, 'folder:mA')
                until(pages[0], "document.querySelector('.mails').ariaBusy!=='true'")
                pages[1].evaluate("action('folder:L3')")
                pages[1].evaluate(WITHOUT_DEMO)
            for page in pages:
                page.mouse.move(0, 0)
                page.evaluate('document.activeElement.blur()')
            wait_for_pictures(*pages)
            if region != '.inbox':
                for page in pages: page.evaluate("document.querySelector('.panes').replaceChildren()")
            for page in pages: HOW[os.environ.get('HOW', 'now')](page)
            for side, page in zip('cp', pages):
                one, two = (page.locator(region).first.screenshot() for _ in range(2))
                moved += one != two
                seen.setdefault(hashlib.sha256(one).hexdigest()[:8], [one, []])[1].append(f'{side}{n}')
                if one != two: seen.setdefault(hashlib.sha256(two).hexdigest()[:8], [two, []])[1].append(f'{side}{n}second')
            if n == 0:
                print(pages[0].evaluate("[...document.images].map(i=>i.src.split('/').pop()+' '+i.width+'x'+i.height).join(', ')"))
            for page in pages: page.close()
        print(f'== {width} {view} {dark or "light"} {region}: {len(seen)} pictures of {2 * times}, {moved} moved, {time.monotonic() - began:.0f} s')
        most = max(seen.values(), key=lambda s: len(s[1]))
        for name, (png, who) in seen.items():
            data = [base64.b64encode(p).decode() for p in (most[0], png)]
            print(name, len(who), who[:8], pictures.evaluate(WHERE, data))
            if len(seen) > 1:
                (out / f'{width}-{view}-{"dark" if dark else "light"}-{name}.png').write_bytes(png)
                if os.environ.get('CI'): print(f'PNG {width}-{view}-{"dark" if dark else "light"}-{name} {data[1]}')
        sys.stdout.flush()
    browser.close()
