"""Opens both builds of the client in a browser and compares the frame with the prototype's.
  python tools/ci/frame.py [folder for the pictures]     after `npm run build`
It fails on any error in the console, any request that fails or goes to another host, a font, picture or film that does not load
under the policy, a control that the keyboard does not reach, and any difference to the prototype in the regions of SCREENS."""
import base64, functools, http.server, shutil, sys, threading, time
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


def serve(folder, header=None):
    class Handler(http.server.SimpleHTTPRequestHandler):
        def end_headers(self):
            if header: self.send_header('Content-Security-Policy', header)
            super().end_headers()

        def log_message(self, *_): pass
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


def same(pages, pictures, region, what, errors, moving=False):
    """Compares one region of the client's window and the prototype's. With motion on there are no pictures to compare."""
    ours, theirs = pages
    # Every animation of the styles, one second after its start.
    for page in pages: page.evaluate('document.getAnimations().forEach(a=>{a.pause();a.currentTime=1000})')
    a, b = ours.evaluate(BOXES, region), theirs.evaluate(BOXES, region)
    first = next((f'\n  prototype {y}\n  client    {x}' for x, y in zip(a, b) if x != y), f'{len(b)} and {len(a)} elements')
    assert a == b, f'{what} differs: {first}'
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
        same(pages, pictures, region, f'{name} {step} {region}', errors, moving)
        regions += 1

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


# --- C05: the lists of letters

# Name, the commands for the client and for the prototype where they differ, and the region. A command is what a button's `data-do` has.
LISTS = [
    ('inbox', [], [], '.inbox'), ('unread', ['filter:unread'], None, '.inbox'), ('starred only', ['filter:starred'], None, '.inbox'),
    ('nothing starred', ['folder:Sent', 'filter:starred'], None, '.inbox'),
    *[(folder, ['folder:' + folder], None, '.inbox') for folder in ('Starred', 'Sent', 'Archive', 'Trash', 'Spam', 'Snoozed', 'Scheduled', 'Drafts')],
    ('Travel', ['folder:m9'], ['folder:L2'], '.inbox'), ('Keepsakes', ['folder:mA'], ['folder:L3'], '.inbox'),
    ('bulk', ['beginBatch', 'toggle:eE', 'toggle:eC'], ['beginBatch', 'toggle:0', 'toggle:2'], '.inbox'),
    ('all', ['beginBatch', 'all'], None, '.inbox'),
    ('after a batch', ['beginBatch', 'toggle:eE', 'toggle:eC', 'batch:Archive'], ['beginBatch', 'toggle:0', 'toggle:2', 'batch:Archive'], '.inbox'),
    ('the notice', ['beginBatch', 'toggle:eE', 'toggle:eC', 'batch:Archive'], ['beginBatch', 'toggle:0', 'toggle:2', 'batch:Archive'], '#notice'),
    ('star', ['star:eE', 'star:eD'], ['star:0', 'star:1'], '.inbox'), ('move', ['move:Trash'], None, '.inbox'),
    ('add-label', ['addLabel'], None, '.dialog'), ('actions', ['more'], None, '.dialog'), ('tools', ['filters'], None, '.dialog'),
]
LIST_WINDOWS = [('web', 1440, 920), ('web', 1000, 800), ('web', 360, 780), ('ios', 390, 844)]


def act(page, script, arg=None):
    """Runs a script of the page that gives a promise, and waits for its end. Playwright's own waiting broke off now and then
    ("Promise was collected", which it reports as a navigation), so the page keeps the promise and is asked."""
    page.evaluate("()=>{window.step=''}")
    page.evaluate(f"arg=>{{({script})(arg).then(()=>{{window.step='done'}},e=>{{window.step=String(e)}})}}", arg)
    until(page, "window.step!==''")
    assert page.evaluate('window.step') == 'done', page.evaluate('window.step')


CLIENT = "cmd=>import('/app/main.js').then(m=>m.action(cmd))"
# Two texts of the prototype speak of its demonstration; they are in the list of changed texts in section b of the plan. The buttons
# below a letter are C06's, and they move the notice.
WITHOUT_DEMO = """()=>{
 const check=document.querySelector('.mailhead [data-do=receive]');if(check)check.ariaLabel='Check mail'
 for(const e of document.querySelectorAll('.option[data-do=receive]'))e.lastChild.textContent='Check mail'
 document.querySelector('.replies')?.remove()
}"""


def lists(browser, client, proto, errors):
    regions, pictures = 0, browser.new_page()
    for dark in (False, True):
        for platform, width, height in LIST_WINDOWS:
            pages = [browser.new_page(viewport={'width': width, 'height': height}, reduced_motion='reduce', timezone_id='UTC') for _ in range(2)]
            ours, theirs = pages
            watch(ours, client, errors)
            for page in pages: page.clock.set_fixed_time('2026-04-08T12:00:00Z')
            for name, mine, other, region in LISTS:
                for page, origin in ((ours, client), (theirs, proto + 'index.html')):
                    page.goto(origin + f'?platform={platform}&view=mail' + ('&theme=dark' if dark else ''))
                    ready(page)
                    # A notice goes away by itself after four seconds. Here it stays until it is taken out of the picture below.
                    page.evaluate("()=>{const real=setTimeout;window.setTimeout=(run,ms,...more)=>ms>=4000?0:real(run,ms,...more)}")
                ours.wait_for_selector('.mails .row')
                # The draft is C07's. On a narrow window the client opens no letter by itself, and these two act on the open one.
                theirs.evaluate("mail=mail.filter(m=>m.box!=='Drafts');render()")
                if ours.evaluate("document.body.classList.contains('mobile')") and name in ('actions', 'move'):
                    act(ours, "()=>import('/app/state.js').then(s=>s.change({letter:'eE'}))")
                for step in mine:
                    act(ours, CLIENT, step)
                    until(ours, "document.querySelector('.mails').ariaBusy!=='true'")
                for step in mine if other is None else other: theirs.evaluate('cmd=>action(cmd)', step)
                theirs.evaluate(WITHOUT_DEMO)
                if name in ('after a batch', 'move', 'the notice'): ours.wait_for_selector('#notice div')
                for page in pages:
                    if region != '#notice': page.evaluate("document.querySelector('#notice').replaceChildren()")
                    page.mouse.move(0, 0)
                    page.evaluate('document.activeElement.blur()')
                if shots: ours.screenshot(path=shots / f'list-{platform}-{width}-{"dark" if dark else "light"}-{name}.png')
                # The letter is C06's, and it shows through at the corners of a dialog and of the notice.
                if region != '.inbox':
                    for page in pages: page.evaluate("document.querySelector('.panes').style.visibility='hidden'")
                wait_for_pictures(*pages)
                look = f'{platform} {width} {"dark" if dark else "light"} {name}'
                same(pages, pictures, region, look, errors)
                assert ours.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'{look}: scrolls sideways'
                regions += 1
            for page in pages: page.close()
    want = 2 * len(LIST_WINDOWS) * 23
    assert regions == want, f'{regions} lists were compared, not {want}'
    print(f'lists: {regions} regions compared with the prototype, with the same limits')


# Another device of the same member, and the connection: the check plays them on a pretend server of its own.
OWN_SERVER = """()=>Promise.all([import('/fake/fake.js'),import('/app/registry.js'),import('/app/main.js')]).then(async([{createFake},{startCards},{loadNavigation}])=>{
 window.server=createFake();window.phone=server.device('2'.repeat(32));startCards(server.port);await loadNavigation(server.port)
})"""


def letters(browser, origin, errors):
    page = browser.new_page(viewport={'width': 1440, 'height': 920}, timezone_id='UTC')
    watch(page, origin, errors)
    key = page.keyboard.press
    rows = "document.querySelectorAll('.mails .row').length"

    def opened():
        page.goto(origin)
        ready(page)
        act(page, OWN_SERVER)
        until(page, rows + '===11')

    def focus(want, what):
        until(page, f"{ACTIVE}==={want!r}", 5)
        page.wait_for_timeout(100)  # an answer of the server draws again
        got = page.evaluate(ACTIVE)
        assert got == want, f'{what}: the focus is on {got}, not on {want}'
    opened()
    page.focus('[data-do="star:eE"]')
    key('Enter')
    page.wait_for_selector('[data-do="star:eE"].gold')
    focus('star:eE', 'after a star')
    # Choosing many by keyboard, moving them and taking it back.
    page.focus('[data-do=beginBatch]')
    key('Enter')
    page.wait_for_selector('.batch')
    page.focus('[data-do="toggle:eE"]')
    key('Space')
    focus('toggle:eE', 'after choosing')
    assert page.get_attribute('[data-do="toggle:eE"]', 'aria-pressed') == 'true'
    page.focus('[data-do="batch:Trash"]')
    key('Enter')
    until(page, rows + '===10')
    assert page.evaluate("document.activeElement!==document.body"), 'the focus is lost after a batch'
    page.click('#notice [data-do=undo]')
    until(page, rows + '===11')
    # Another device.
    page.focus('#search')
    page.evaluate("phone.encryptedEmailSet({update:{eD:{'mailboxIds/m1':null,'mailboxIds/m5':true}}})")
    until(page, rows + '===10')
    focus('search', 'news while the member is in the search field')
    page.evaluate("window.field=document.activeElement")
    page.keyboard.type('kyoto')
    page.evaluate("server.deliver({from:{name:'Mia',address:'mia@example.org'},subject:'About Kyoto',text:'Hi'})")
    until(page, rows + '===3')
    assert page.evaluate("document.activeElement===field&&field.value==='kyoto'"), 'news took the search field away'
    key('Escape')
    # A new label, with news while its dialog is open.
    page.focus('[data-do=addLabel]')
    key('Enter')
    page.wait_for_selector('#labelForm')
    page.keyboard.type('Bills')
    page.evaluate("server.deliver({from:{name:'Mia',address:'mia@example.org'},subject:'Tea',text:'Hi'})")
    until(page, rows + '===12')
    assert page.input_value('#labelForm input') == 'Bills'
    key('Enter')
    until(page, "[...document.querySelectorAll('aside .label')].some(e=>e.innerText==='Bills')")
    assert page.query_selector('.dialog') is None
    focus('addLabel', 'after a new label')
    # A refused change is put back and said.
    page.evaluate("server.refuse('encryptedEmailSet','rateLimit',{retryAfter:5})")
    page.click('[data-do="star:eC"]')
    page.wait_for_selector('#notice div')
    assert page.query_selector('[data-do="star:eC"].gold') is None
    # No connection: the letters stay; a list that was never loaded says why it is empty; then all comes back.
    page.evaluate('server.offline(true)')
    page.wait_for_selector('.mails .queueNote')
    assert page.evaluate(rows) == 12
    for width, height, name in ((1440, 920, '1440'), (360, 780, '360')):
        page.set_viewport_size({'width': width, 'height': height})
        page.wait_for_selector('.mails .queueNote')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        if shots: page.screenshot(path=shots / f'list-offline-{name}.png')
        act(page, CLIENT, 'folder:Archive')
        page.wait_for_selector('.mails .empty [data-do=check]')
        if shots: page.screenshot(path=shots / f'list-offline-empty-{name}.png')
        act(page, CLIENT, 'folder:Inbox')
    page.set_viewport_size({'width': 1440, 'height': 920})
    page.evaluate('server.offline(false)')
    page.click('[data-do=check]')
    until(page, "document.querySelector('.queueNote')===null")
    page.close()
    print('letters: star, batch, undo, label, another device, a refusal and no connection work, and the focus stays')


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
        letters(browser, page_origin, errors)
        compare(browser, page_origin, proto, errors)
        lists(browser, page_origin, proto, errors)
        browser.close()
finally:
    for server in servers: server.shutdown()
    for error in errors: print(error)
assert not errors, f'{len(errors)} errors, listed above'
print('no error in the console, no failed request, no other host')
