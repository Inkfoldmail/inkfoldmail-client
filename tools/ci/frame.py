"""Opens both builds of the client in a browser and compares the frame with the prototype's.
  python tools/ci/frame.py [folder for the pictures]     after `npm run build`
It fails on any error in the console, any request that fails or goes to another host, a font, picture or film that does not load
under the policy, a control that the keyboard does not reach, any difference to the prototype in the regions of SCREENS, and any
hostile letter of tools/ci/letters/ that runs or fetches something."""
import base64, functools, http.server, re, shutil, sys, threading, time
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[2]
shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None
policy = (root / 'tools/build/policy.txt').read_text().strip()

# What C04 gives to the look check (C13): platform, width, height, view, and the regions that have to be equal to the prototype's.
WINDOW, PHONE = ['header', 'aside'], ['header', 'nav.bottom']
SCREENS = [
    ('web', 1440, 920, 'mail', WINDOW), ('web', 1440, 920, 'calendar', WINDOW), ('web', 1440, 920, 'contacts', WINDOW),
    ('web', 1280, 800, 'mail', WINDOW), ('web', 1000, 800, 'mail', ['header']), ('web', 820, 800, 'mail', ['header']),
    ('web', 390, 844, 'mail', PHONE), ('web', 360, 780, 'mail', PHONE), ('web', 360, 780, 'calendar', PHONE), ('web', 360, 780, 'contacts', PHONE),
    ('macos', 1440, 900, 'mail', ['.titlebar', *WINDOW]), ('windows', 1366, 768, 'mail', ['.titlebar', *WINDOW]),
    ('linux', 1280, 800, 'mail', ['.titlebar', *WINDOW]),
    ('ios', 1280, 960, 'mail', ['#chooser', '.status', *PHONE]), ('android', 1280, 960, 'mail', ['#chooser', '.status', *PHONE]),
    ('ios', 390, 844, 'mail', PHONE), ('android', 412, 915, 'mail', PHONE),
]


def serve(folder, header=None, asked=None):
    class Handler(http.server.SimpleHTTPRequestHandler):
        def end_headers(self):
            if header: self.send_header('Content-Security-Policy', header)
            super().end_headers()

        def log_message(self, *_):
            if asked is not None: asked.append(self.path)
    class Server(http.server.ThreadingHTTPServer):
        request_queue_size = 128
    server = Server(('127.0.0.1', 0), functools.partial(Handler, directory=str(folder)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f'http://127.0.0.1:{server.server_port}/'


def watch(page, origin, errors):
    page.on('console', lambda m: errors.append(f'console: {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(f'page: {e}'))
    page.on('request', lambda r: None if r.url.startswith((origin, 'blob:', 'data:')) else errors.append(f'another host: {r.url}'))
    page.on('response', lambda r: errors.append(f'{r.status}: {r.url}') if r.status >= 400 else None)
    # The check itself closes and redraws windows while files are on their way. `load` proves that each file arrives.
    page.on('requestfailed', lambda r: None if 'ERR_ABORTED' in (r.failure or '') else errors.append(f'failed: {r.url} {r.failure}'))


def until(page, test, seconds=20):
    # The page's policy forbids `eval`, so the test is asked for from outside.
    end = time.monotonic() + seconds
    while not page.evaluate(test):
        assert time.monotonic() < end, f'waited {seconds} s for {test}'
        page.wait_for_timeout(50)


def ready(page):
    page.wait_for_selector('#app header')
    until(page, "document.querySelector('.railtitle')===null||document.querySelectorAll('aside .label').length===4")
    page.evaluate('document.fonts.ready')


LOAD = """async files=>{
 const bad=[]
 for(const [family,weight] of [['Inter',400],['Inter',500],['Inter',600],['Hand',400]]){
  const faces=await document.fonts.load(`${weight} 16px ${family}`)
  if(!faces.length||faces.some(f=>f.status!=='loaded'))bad.push(`${family} ${weight}`)
 }
 await Promise.all(files.map(f=>new Promise(done=>{
  const film=f.endsWith('.mp4'),el=document.createElement(film?'video':'img')
  const end=ok=>{if(!ok)bad.push(f);clearTimeout(timer);el.removeAttribute('src');done()}
  const timer=setTimeout(()=>end(false),20000)
  el.onerror=()=>end(false)
  if(film){el.muted=true;el.onloadeddata=()=>end(el.videoWidth>0)}else el.onload=()=>end(el.naturalWidth>0)
  el.src='style/assets/'+f
 })))
 return bad
}"""


def load(browser, origin, name, errors):
    page = browser.new_page(viewport={'width': 1440, 'height': 920})
    watch(page, origin, errors)
    page.goto(origin)
    ready(page)
    files = sorted(p.name for p in (root / 'dist' / name / 'style/assets').iterdir() if p.suffix in ('.webp', '.png', '.svg', '.mp4'))
    bad = page.evaluate(LOAD, files)
    assert not bad, f'{name}: not loaded: {bad}'
    until(page, "[...document.querySelectorAll('video')].length===2&&[...document.querySelectorAll('video')].every(v=>v.currentTime>0&&!v.paused)")
    # Ori has styles inside its own file. It moves, so the policy lets them work.
    first = page.locator('.brand img').screenshot()
    page.wait_for_timeout(1200)
    assert page.locator('.brand img').screenshot() != first, f'{name}: Ori stands still'
    page.emulate_media(reduced_motion='reduce')
    until(page, "!document.querySelector('video')&&document.querySelector('.land img')")
    assert page.evaluate("document.getAnimations().length") == 0
    print(f'{name}: 4 font faces and {len(files)} pictures and films load; Ori and the two films of the window move, and stop with reduced motion')
    page.close()


ACTIVE = "(document.activeElement.dataset.do??(document.activeElement.id||document.activeElement.className||document.activeElement.tagName))"


def keyboard(browser, origin, errors):
    page = browser.new_page(viewport={'width': 1440, 'height': 920})
    watch(page, origin, errors)
    key, active = page.keyboard.press, lambda: page.evaluate(ACTIVE)

    def expect(want, what):
        got = active()
        assert got == want, f'{what}: the focus is on {got}, not on {want}'
    controls = "[...document.querySelectorAll('#stage button,#stage input,#stage [tabindex=\"0\"]')].filter(e=>e.getClientRects().length)"
    for width, height in ((1440, 920), (1000, 800), (360, 780)):
        page.set_viewport_size({'width': width, 'height': height})
        page.goto(origin)
        ready(page)
        want = page.evaluate(controls + '.length')
        seen = []
        for _ in range(want):
            key('Tab')
            seen.append(page.evaluate(controls + '.indexOf(document.activeElement)'))
            ring = page.evaluate("(s=>s.outlineStyle!=='none'||document.activeElement.matches('.grip,#search'))(getComputedStyle(document.activeElement))")
            assert ring, f'no mark of the focus on {active()}'
        assert seen == list(range(want)), f'{width}: Tab goes {seen}'
        names = page.evaluate(controls + ".filter(e=>!(e.ariaLabel||e.title||e.innerText.trim())).length")
        assert names == 0, f'{width}: {names} controls without a name'
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'{width}: scrolls sideways'
        print(f'keyboard: {want} controls in order at {width} px')
    # The drawer, on the narrow window.
    page.focus('[data-do=drawer]')
    key('Enter')
    page.wait_for_selector('.drawer')
    expect('close', 'drawer')
    key('Shift+Tab')
    assert page.evaluate("document.activeElement.closest('.drawer')!==null&&" + ACTIVE + "!=='close'"), 'Shift+Tab leaves the drawer'
    key('Tab')
    expect('close', 'the round through the drawer')
    key('Escape')
    assert page.query_selector('.dialog') is None
    expect('drawer', 'after Escape')
    key('Enter')
    page.focus('.drawer [data-do=theme]')
    key('Enter')
    page.wait_for_selector('body.dark')
    expect('drawer', 'after the theme from the drawer')
    # The wide window.
    page.set_viewport_size({'width': 1440, 'height': 920})
    page.goto(origin)
    ready(page)
    key('/')
    expect('search', '/')
    page.keyboard.type('Kyoto <b>')
    expect('search', 'typing')
    assert page.input_value('#search') == 'Kyoto <b>'
    page.wait_for_selector('.find [data-do=clear]')
    key('Escape')
    page.wait_for_selector('.find kbd')
    page.focus('.grip')
    before = page.evaluate("document.querySelector('.inbox').offsetWidth")
    key('ArrowRight')
    assert page.evaluate("document.querySelector('.inbox').offsetWidth") == before + 16
    page.focus('[data-do=theme]')
    key('Enter')
    page.wait_for_selector('body.dark')
    expect('theme', 'after the theme')
    page.focus('[data-do=platforms]')
    key('Enter')
    page.wait_for_selector('.dialog')
    page.focus('[data-do="os:macos"]')
    key('Space')
    page.wait_for_selector('.titlebar')
    expect('platforms', 'after choosing a platform')
    page.focus('[data-do="view:calendar"]')
    key('Enter')
    page.wait_for_selector('.page-calendar')
    expect('view:calendar', 'after changing the view')
    key('c')
    page.wait_for_selector('#notice div')
    assert page.evaluate('localStorage.length') == 0, 'the page kept something in the browser'
    print('keyboard: drawer, search, divider, theme, platform and view work and give the focus back')
    # Typing in the search of a narrow window must not lose the field.
    page.set_viewport_size({'width': 360, 'height': 780})
    page.goto(origin)
    ready(page)
    page.focus('#search')
    page.keyboard.type('tea')
    expect('search', 'typing on a phone')
    assert page.input_value('#search') == 'tea'
    page.close()


def flight(browser, origin, errors):
    page = browser.new_page(viewport={'width': 1280, 'height': 800})
    watch(page, origin, errors)
    page.goto(origin)
    ready(page)
    play = """still=>import('/ui/dialog.js').then(({fly})=>{window.ended=0;fly({name:'Hana',subject:'<i>Tea</i>',text:'See you <b>there</b>',note:'Sample',dark:false,still},()=>window.ended++)})"""
    page.evaluate(play, False)
    page.wait_for_selector('.journey canvas')
    page.wait_for_timeout(1500)
    if shots: page.screenshot(path=shots / 'flight.png')
    until(page, 'window.ended===1')
    assert page.query_selector('.journey') is None
    page.evaluate(play, False)
    page.keyboard.press('Escape')
    assert page.evaluate('window.ended') == 1 and page.query_selector('.journey') is None
    page.evaluate(play, True)
    assert page.evaluate('window.ended') == 1 and page.query_selector('.journey') is None
    print('flight: it ends by itself, by Escape, and does not start when it is switched off')
    page.close()


BOXES = """sel=>[...document.querySelector(sel).querySelectorAll('*'),document.querySelector(sel)].map(e=>{
 const r=e.getBoundingClientRect(),s=getComputedStyle(e)
 return [e.tagName,e.getAttribute('class')?.trim().replace(/ +/g,' ')||'',r.x,r.y,r.width,r.height,s.font,s.color,s.backgroundColor,s.borderRadius,s.boxShadow,s.cursor,s.animation,e.getAttribute('aria-label')||'',new URL(e.getAttribute('src')||'x:',location).pathname.split('/').pop(),e.autoplay,e.loop,e.muted].join('|')
})"""


# Measured: of the first four runs in the workflow three were equal in every pixel, and one had 9 pixels of one header off by 1 of 255.
# So a region may have pixels that are off by 1, and at most 24 of them: the 9 that were measured, with a margin.
# Raise either number only with a new measurement, written here and shown in the pull request.
LIMIT, PIXELS = 1, 24
DIFFERENCE = """async both=>{
 const [a,b]=await Promise.all(both.map(async data=>{
  const im=new Image();im.src='data:image/png;base64,'+data;await im.decode()
  const c=new OffscreenCanvas(im.width,im.height).getContext('2d');c.drawImage(im,0,0)
  return c.getImageData(0,0,im.width,im.height)
 }))
 if(a.width!==b.width||a.height!==b.height)return [255,-1]
 let far=0,count=0
 for(let i=0;i<a.data.length;i+=4){
  const d=Math.max(...[0,1,2].map(k=>Math.abs(a.data[i+k]-b.data[i+k])))
  if(d)count++
  far=Math.max(far,d)
 }
 return [far,count]
}"""


# Both windows are drawn from nothing before a picture, so that both have the same history.
AFRESH = """async()=>{
 const frames=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))),stage=document.querySelector('#stage').style
 stage.display='none';await frames();stage.display='';await frames()
}"""


def wait_for_pictures(*pages):
    for page in pages: until(page, '[...document.images].every(i=>i.complete)')


def one_screen(browser, pictures, client, proto, errors, dark, screen, moving=False):
    """Compares one screen and what opens from it. Returns the number of regions. With motion on there are no pictures to compare."""
    platform, width, height, view, parts = screen
    name = f'{platform} {width} {view} {"dark" if dark else "light"}'
    query = f'?platform={platform}&view={view}' + ('&theme=dark' if dark else '')
    regions = 0
    ours, theirs = pages = [browser.new_page(viewport={'width': width, 'height': height}, reduced_motion='no-preference' if moving else 'reduce') for _ in range(2)]
    watch(ours, client, errors)

    def both(region, step=''):
        nonlocal regions
        what = f'{name} {step} {region}'
        # Every animation of the styles, one second after its start.
        for page in pages: page.evaluate('document.getAnimations().forEach(a=>{a.pause();a.currentTime=1000})')
        a, b = ours.evaluate(BOXES, region), theirs.evaluate(BOXES, region)
        first = next((f'\n  prototype {y}\n  client    {x}' for x, y in zip(a, b) if x != y), f'{len(b)} and {len(a)} elements')
        assert a == b, f'{what} differs: {first}'
        regions += 1
        if moving: return
        for page in pages: page.evaluate(AFRESH)
        x, y = (page.locator(region).first.screenshot() for page in pages)
        far, count = pictures.evaluate(DIFFERENCE, [base64.b64encode(p).decode() for p in (x, y)])
        if far: print(f'{what}: {count} pixels differ, by up to {far} of 255')
        if far > LIMIT or count > PIXELS:
            if shots:
                (shots / 'client.png').write_bytes(x)
                (shots / 'prototype.png').write_bytes(y)
            errors.append(f'{what}: {count} pixels differ, by up to {far} of 255')

    def rest(page):
        page.mouse.move(0, 0)
        page.evaluate('document.activeElement.blur()')

    def keep(step=''):
        if shots: ours.screenshot(path=shots / (name.replace(' ', '-') + step + '.png'))
    try:
        for page, origin in ((ours, client), (theirs, proto + 'index.html')):
            page.clock.set_fixed_time('2026-04-08T12:00:00')  # the day on which the prototype always is
            page.goto(origin + query)
            ready(page)
        # The prototype's one draft is on the device only, so the frame has no number for it before C07.
        theirs.evaluate("mail=mail.filter(m=>m.box!=='Drafts');render()")
        wait_for_pictures(*pages)
        keep()
        # The panes belong to later cards.
        for page in pages: page.evaluate("document.querySelector('.panes').replaceChildren()")
        for region in parts: both(region)
        if view != 'mail': return regions
        wide = 'aside' in parts
        for step, region in [('platforms', '.dialog'), ('folders', 'aside')] if wide else [('drawer', '.dialog')]:
            for page in pages:
                page.click(f'[data-do={step}]')
                rest(page)
                page.evaluate("document.querySelector('.panes').style.visibility='hidden'")  # it shows through at the corners of a dialog
            wait_for_pictures(*pages)
            both(region, step)
            for page in pages: page.evaluate("document.querySelector('.panes').style.visibility=''")
            keep('-' + step)
            for page in pages:
                if page.query_selector('.dialog'): page.keyboard.press('Escape')
        if platform == 'web' and width in (1440, 360):
            # The gate of signing in: its frame is C04's, its form is not.
            theirs.evaluate("authScreen('login')")
            ours.evaluate("""dark=>import('/ui/dialog.js').then(async d=>{const {html}=await import('/ui/html.js');
              d.showGate('Welcome back','Sign in to your self-hosted mailbox.',html``,dark)})""", dark)
            for page in pages: rest(page)
            wait_for_pictures(*pages)
            for region in ('.gateArt', '.authHead', '.authBody h1', '.authBody p'): both(region, 'gate')
            keep('-gate')
        if platform == 'web' and width == 1440:
            ours.goto(client + query)
            theirs.goto(proto + 'index.html' + query + '&moment=quiet')
            for page in pages: ready(page)
            ours.click('aside .label:last-child')
            for page in pages: rest(page)
            wait_for_pictures(*pages)
            both('.postcard', 'nothing chosen')
        return regions
    finally:
        for page in pages: page.close()


def compare(browser, client, proto, errors):
    regions, pictures = 0, browser.new_page()
    for dark in (False, True):
        for screen in SCREENS:
            regions += one_screen(browser, pictures, client, proto, errors, dark, screen)
    moving = sum(one_screen(browser, pictures, client, proto, errors, dark, screen, True) for dark in (False, True) for screen in (SCREENS[0], SCREENS[7]))
    # An empty list, or a way out that is too early, must not pass.
    assert (regions, moving) == (132, 32), f'{regions} and {moving} regions were compared, not 132 and 32'
    print(f'motion on: {moving} regions have the same elements, files, places, sizes, styles and animations')
    print(f'look: {regions} regions compared with the prototype in place, size and style, with at most {PIXELS} pixels of a region off by {LIMIT} of 255')


# The client as `start-app.js` starts it, but the test holds the fake server and the first letter has its photo.
START = """import './cards.js'
import {start} from './main.js'
import {pictures} from './sample.js'
import {createFake} from '../fake/fake.js'
import {sample} from '../fake/sample.js'
const photo=new Uint8Array(await(await fetch('/style/assets/kyoto.webp')).arrayBuffer())
window.fake=createFake({data:sample({photo})})
start({port:window.fake.port,pictures})"""
READ = "id=>import('/app/main.js').then(m=>m.action('read:'+id))"
DELIVER = """letter=>window.fake.deliver({from:{name:'Eve Example',address:'eve@evil.example'},subject:'Hello',text:'',...letter,
 attachments:(letter.attachments??[]).map(a=>({...a,bytes:new TextEncoder().encode(a.text)}))})"""
BY_SUBJECT = """async subject=>{const {port}=window.fake,{ids}=await port.encryptedEmailQuery({})
 return (await port.encryptedEmailGet({ids})).list.find(l=>l.subject===subject).id}"""
CLICK_ALL = "document.querySelectorAll('a,button,input,p,rect').forEach(e=>e.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true})))"
FRAME_POLICY = """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; base-uri 'none'; form-action 'none'">"""


def outside():
    """Stands for every host of the web. It notes each connection, before a single byte is asked for."""
    met = []

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            met.append(self.headers.get('Host', '') + self.path)
            self.send_response(200)
            self.send_header('Content-Type', 'text/html')
            self.end_headers()
            self.wfile.write(b'<title>outside</title>')

        do_POST = do_GET

        def log_message(self, *_): pass

    class Server(http.server.ThreadingHTTPServer):
        def process_request(self, *args):
            met.append('a connection')
            super().process_request(*args)

        def handle_error(self, *_): pass  # a TLS greeting is no HTTP; the connection is noted already

    server = Server(('127.0.0.1', 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, met


def client(browser, origin, width=1280, height=800, **more):
    page = browser.new_page(viewport={'width': width, 'height': height}, reduced_motion='reduce', timezone_id='UTC', **more)
    page.route('**/app/start.js', lambda route: route.fulfill(content_type='text/javascript', body=START))
    page.goto(origin)
    ready(page)
    return page


def letter_frame(page):
    page.wait_for_selector('.reader iframe')
    page.wait_for_timeout(400)
    return page.query_selector('.reader iframe').content_frame()


def hostile(pw, folder):
    """Each hostile letter three times: in the open, where it has to reach the web, or the sample proves nothing; in the client; and in the
    client's frame without the cleaning before it, where the sandbox and the policies have to stop every request. In the client itself not
    even a connection may be opened."""
    out, met = outside()
    asked = []
    server, origin = serve(folder, policy, asked)
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=[f'--host-resolver-rules=MAP *.example 127.0.0.1:{out.server_port}'])
    samples = sorted((root / 'tools/ci/letters').glob('*.html'))
    assert len(samples) == 14, f'{len(samples)} hostile letters, not 14'
    try:
        for sample in samples:
            text = sample.read_text()
            page = browser.new_page()
            page.goto('http://open.example/')
            met.clear()
            page.evaluate("text=>{const f=document.createElement('iframe');f.srcdoc=text;document.body.append(f)}", text)
            page.wait_for_timeout(500)
            for frame in page.frames[1:2]:
                try: frame.evaluate(CLICK_ALL)
                except Exception: pass  # it has gone where the letter wanted
            page.wait_for_timeout(300)
            assert any('/' in m for m in met), f'{sample.name}: does nothing in the open, so it shows nothing'
            in_the_open = len([m for m in met if '/' in m])
            page.context.close()

            for way in ('in the client', 'without the cleaning'):
                page = client(browser, origin)
                strange = []
                page.on('dialog', lambda d: (strange.append(f'dialog {d.message}'), d.dismiss()))
                page.context.on('page', lambda p: strange.append(f'window {p.url}'))
                page.on('download', lambda d: strange.append(f'download {d.url}'))
                address = page.url
                body = text if way == 'in the client' else 'Hello Jamie LETTER'
                page.evaluate(READ, page.evaluate(DELIVER, {'html': body}))
                frame = letter_frame(page)
                assert 'Hello Jamie' in frame.inner_text('body'), f'{sample.name} {way}: the letter is not shown'
                box = page.query_selector('.reader iframe')
                assert box.get_attribute('sandbox') == '' and FRAME_POLICY in box.get_attribute('srcdoc').split('<body')[0]
                if way == 'in the client':
                    met.clear()
                    # The letter is opened once more: what the first time did is on record from here on.
                    asked.clear()
                    page.evaluate(READ, page.evaluate(DELIVER, {'html': body}))
                else:
                    page.wait_for_timeout(200)
                    met.clear()
                    asked.clear()
                    page.evaluate("""text=>{const old=document.querySelector('.reader iframe'),f=old.cloneNode();
                      f.srcdoc=old.srcdoc.replace('Hello Jamie LETTER',()=>text);old.replaceWith(f)}""", text)
                frame = letter_frame(page)
                assert 'Hello Jamie' in frame.inner_text('body'), f'{sample.name} {way}: the letter is not shown'
                frame.evaluate(CLICK_ALL)
                page.wait_for_timeout(300)
                # Our own window may load its own pictures again when it is drawn again; the letters name none of them.
                own = page.evaluate("[...document.querySelectorAll('img')].map(i=>new URL(i.src).pathname)")
                asked[:] = [a for a in asked if a not in own]
                if way != 'in the client': met[:] = [m for m in met if '/' in m]
                assert not (met or asked or strange), f'{sample.name} {way}: {met} {asked} {strange}'
                assert page.url == address and page.title().startswith('Mail'), f'{sample.name} {way}: moved our window'
                assert page.evaluate("document.querySelectorAll('.reader script,.reader iframe').length") == 1
                if way == 'in the client':
                    links = page.eval_on_selector_all('.reader article a', "all=>all.map(a=>[a.href,a.target,a.rel])")
                    assert all(h.startswith(('http://', 'https://', 'mailto:')) and t == '_blank' and r == 'noopener noreferrer' for h, t, r in links), links
                    if sample.stem == 'links':
                        assert [h for h, _, _ in links] == ['http://web.evil.example/page', 'http://top.evil.example/', 'https://user@blank.evil.example/', 'mailto:hana@friends.example'], links
                page.context.close()
            print(f'hostile letter {sample.stem}: {in_the_open} requests in the open, no request and no connection in the client, no request without the cleaning')
    finally:
        browser.close()
        for s in (out, server): s.shutdown()


def styles_need(pw, folder):
    """The question of C04: does HTML mail need 'unsafe-inline' for styles? A letter is read without them, so the policy stays as it is.
    The policy of the frame alone cannot allow them: the page's counts as well."""
    server, origin = serve(folder, policy)
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    try:
        page = client(browser, origin)
        page.evaluate(READ, page.evaluate(DELIVER, {'html': '<h1>Offer</h1><p>Hello <b>Jamie</b></p><table border="1"><tr><td align="right" width="200">12</td></tr></table>'}))
        frame = letter_frame(page)
        look = "[...document.querySelectorAll('h1,b,td')].map(e=>{const s=getComputedStyle(e);return [e.tagName,s.fontWeight,s.textAlign,e.offsetWidth>=200]})"
        assert frame.evaluate(look) == [['H1', '700', 'start', True], ['B', '700', 'start', False], ['TD', '400', '-webkit-right', True]], frame.evaluate(look)
        page.evaluate("""()=>{const old=document.querySelector('.reader iframe'),f=old.cloneNode();
          f.srcdoc=old.srcdoc.replace("img-src data:","img-src data:; style-src 'unsafe-inline'").replace('<h1','<h1 style="font-weight:100"');old.replaceWith(f)}""")
        assert letter_frame(page).evaluate("getComputedStyle(document.querySelector('h1')).fontWeight") == '700', 'the page\'s policy no longer reaches into the frame'
        print('styles: a letter keeps its structure without its own styles; the frame\'s own policy cannot allow them')
    finally:
        browser.close()
        server.shutdown()


def letters(browser, origin, proto, pictures, errors):
    """The states of a letter, its files and the keyboard; and the letter beside the prototype's."""
    page = client(browser, origin)
    watch(page, origin, errors)
    def show(letter):
        id = page.evaluate(DELIVER, letter)
        page.evaluate(READ, id)
        return id
    where = "async id=>Object.keys((await window.fake.port.encryptedEmailGet({ids:[id]})).list[0].mailboxIds).join()"
    inbox = page.evaluate("window.fake.port.mailboxGet({ids:null}).then(a=>a.list.find(b=>b.role==='inbox').id)")
    text = lambda: page.inner_text('.reader')
    file = [{'name': 'page.html', 'type': 'text/html', 'text': '<script>alert(1)</script>'}]
    for outcome, words in (('good', 'Reply'), ('cannotCheck', 'cannot check the letter now'), ('bodyFails', 'failed its check'), ('listFails', 'failed its check'), ('notVerified', 'Not verified')):
        id = show({'text': 'The secret text', 'outcome': outcome, 'attachments': file})
        page.wait_for_selector(f'.reader:has-text("{words}")')
        page.wait_for_timeout(100)
        assert ('The secret text' in text()) == (outcome in ('good', 'notVerified')), outcome
        assert page.evaluate(where, id) == inbox, f'{outcome}: the letter was moved'
        if not shots: continue
        for width, height in ((1280, 800), (360, 780)):
            page.set_viewport_size({'width': width, 'height': height})
            for theme in ('light', 'dark'):
                page.wait_for_timeout(200)
                page.screenshot(path=shots / f'letter-{outcome}-{width}-{theme}.png')
                page.evaluate("import('/app/main.js').then(m=>m.action('theme'))")
        page.set_viewport_size({'width': 1280, 'height': 800})
    # A file is saved under its name and never opened.
    show({'text': 'A file', 'attachments': file})
    page.wait_for_selector('[data-do="download:1"]')
    with page.expect_download() as saved: page.click('[data-do="download:1"]')
    assert saved.value.suggested_filename == 'page.html' and len(page.context.pages) == 1
    # The conversation, once a device has opened both letters.
    for body in ('The first letter', 'The second letter'): show({'text': body, 'threadId': 'A' * 43})
    page.wait_for_selector('.reader .thread:has-text("2 letters")')
    page.click('.reader .thread summary')
    page.click('.reader .threadRow')
    page.wait_for_selector('.reader .copy:has-text("The first letter")')
    # A lost connection is not a failed check, and "Try again" opens the letter.
    kyoto = page.evaluate(BY_SUBJECT, 'A weekend in Kyoto')
    page.evaluate("window.fake.offline(true)")
    page.evaluate(READ, kyoto)
    page.wait_for_selector('.reader:has-text("could not be opened")')
    page.evaluate("window.fake.offline(false)")
    page.focus(f'.reader [data-do="read:{kyoto}"]')
    page.keyboard.press('Enter')
    page.wait_for_selector('.reader .kyoto img')
    # The dialogs give the focus back.
    for action in ('mailTrust', 'photo:1'):
        page.focus(f'.reader [data-do="{action}"]')
        page.keyboard.press('Enter')
        page.wait_for_selector('.dialog')
        if shots: page.screenshot(path=shots / f'letter-{action.split(":")[0]}.png')
        page.keyboard.press('Escape')
        assert page.evaluate(ACTIVE) == action, page.evaluate(ACTIVE)
    # Every address of a file is given back when the session ends.
    photo = page.get_attribute('.reader .kyoto img', 'src')
    page.evaluate("import('/app/state.js').then(s=>s.forget()).then(()=>import('/app/frame.js')).then(f=>f.render())")
    assert page.query_selector('.reader .copy') is None
    gone = page.evaluate("src=>new Promise(r=>{const i=new Image();i.onload=()=>r(false);i.onerror=()=>r(true);i.src=src})", photo)
    assert gone, 'the photo outlives the session'
    errors[:] = [e for e in errors if photo not in e and 'ERR_FILE_NOT_FOUND' not in e]
    page.context.close()
    # An HTML letter in the narrowest window, by keyboard.
    page = client(browser, origin, 360, 780)
    watch(page, origin, errors)
    page.evaluate(READ, page.evaluate(DELIVER, {'html': '<h1>Hello Jamie</h1><p style="color:red">See <a href="https://shop.example/tea">our tea</a>.</p><img src="https://shop.example/1.gif"><table width="900"><tr><td>Wide</td></tr></table>'}))
    letter_frame(page)
    assert page.evaluate(ACTIVE) == 'back', 'the focus is lost when a letter opens on a narrow window'
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'a letter scrolls our window sideways'
    assert 'A picture from the web is not loaded' in text()
    page.focus('.reader summary')
    page.keyboard.press('Enter')
    page.keyboard.press('Tab')
    assert page.evaluate("document.activeElement.href") == 'https://shop.example/tea'
    if shots:
        for width, height in ((360, 780), (1280, 800)):
            page.set_viewport_size({'width': width, 'height': height})
            for theme in ('light', 'dark'):
                page.wait_for_timeout(300)
                page.screenshot(path=shots / f'letter-html-{width}-{theme}.png')
                page.evaluate("import('/app/main.js').then(m=>m.action('theme'))")
    page.context.close()

    regions = 0
    for dark in (False, True):
        for width, height in ((1440, 920), (360, 780)):
            ours, theirs = pages = client(browser, origin, width, height), browser.new_page(viewport={'width': width, 'height': height}, reduced_motion='reduce', timezone_id='UTC')
            watch(ours, origin, errors)
            query = '?platform=web&view=mail' + ('&theme=dark' if dark else '')
            for page, start in ((ours, origin), (theirs, proto + 'index.html')):
                page.clock.set_fixed_time('2026-04-08T12:00:00')
                page.goto(start + query)
                ready(page)
            for index, mine in ((0, 'A weekend in Kyoto'), (2, 'Coffee this Saturday?')):
                ours.evaluate(READ, ours.evaluate(BY_SUBJECT, mine))
                theirs.evaluate("id=>{selected=id;detail=true;current().unread=false;render()}", index)
                ours.wait_for_selector('.reader .sign')
                if index == 0: ours.wait_for_selector('.reader .kyoto img')
                ours.wait_for_timeout(300)
                # What differs on purpose: see docs/status/C06.md.
                theirs.evaluate("""()=>{const $=s=>document.querySelector(s)
                  $('.pager')?.remove();$('.trust .protocol').textContent='Checked';$('.letterMeta').childNodes[1].textContent='jamie.rivera@example.com'
                  $('.reader time').innerHTML='<span>Apr 8, </span>'+$('.reader time').lastChild.textContent
                  document.querySelectorAll('.reader [data-do^="read:"]').forEach(e=>e.remove())
                  const k=$('.kyoto');if(k){k.ariaLabel=k.title='Enlarge kyoto.webp'}}""")
                for page in pages:
                    page.mouse.move(0, 0)
                    page.evaluate('document.activeElement.blur()')
                    wait_for_pictures(page)
                if shots: ours.screenshot(path=shots / f'letter-{index}-{width}-{"dark" if dark else "light"}.png')
                # The photo's own pixels are left out; its place, size and style count. Measured in 8 comparisons (Chromium 160): ours is equal to
                # itself and to the same file from our host; the prototype differs from itself in 33 pixels by 1 at 1440 px; and once the two
                # differed in 27,299 pixels by up to 21 at 360 px.
                ours.evaluate("document.querySelectorAll('.reader .files').forEach(e=>e.remove())")  # our chip to save the photo
                for page in pages: page.evaluate("document.querySelectorAll('.kyoto img').forEach(e=>e.style.visibility='hidden')")
                for region in ('.utilities', '.headline', '.sender', '.deliveryMeta', '.copy', '.replies'):
                    what = f'letter {index} {width} {"dark" if dark else "light"} {region}'
                    # The photo is a file of the letter, so its address has no name.
                    a, b = ([re.sub(r'\|(kyoto\.webp|[0-9a-f-]{36})\|', '|photo|', row) for row in page.evaluate(BOXES, '.reader ' + region)] for page in pages)
                    first = next((f'\n  prototype {y}\n  client    {x}' for x, y in zip(a, b) if x != y), f'{len(b)} and {len(a)} elements')
                    assert a == b, f'{what} differs: {first}'
                    for page in pages: page.evaluate(AFRESH)
                    x, y = (page.locator('.reader ' + region).first.screenshot() for page in pages)
                    far, count = pictures.evaluate(DIFFERENCE, [base64.b64encode(p).decode() for p in (x, y)])
                    if far > LIMIT or count > PIXELS: errors.append(f'{what}: {count} pixels differ, by up to {far} of 255')
                    regions += 1
            for page in pages: page.context.close()
    assert regions == 48, f'{regions} regions of letters were compared, not 48'
    print(f'letters: every state of the check, files, photo, focus; {regions} regions compared with the prototype')


if shots: shots.mkdir(parents=True, exist_ok=True)
servers, errors = [], []
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
        for name in ('page', 'app'):
            server, origin = serve(root / 'dist' / name, policy)
            servers.append(server)
            load(browser, origin, name, errors)
            if name == 'page': page_origin = origin
        keyboard(browser, page_origin, errors)
        flight(browser, page_origin, errors)
        server, proto = serve(root / 'prototype')
        servers.append(server)
        compare(browser, page_origin, proto, errors)
        letters(browser, page_origin, proto, browser.new_page(), errors)
        styles_need(pw, root / 'dist/page')
        hostile(pw, root / 'dist/page')
        browser.close()
finally:
    for server in servers: server.shutdown()
    for error in errors: print(error)
assert not errors, f'{len(errors)} errors, listed above'
print('no error in the console, no failed request, no other host')
