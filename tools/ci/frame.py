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


def window(browser, width, height, motion='reduce'):
    """A window for the comparison. All that could come from the machine is said here."""
    page = browser.new_page(viewport={'width': width, 'height': height}, device_scale_factor=1, color_scheme='light', reduced_motion=motion,
                            locale='en-US', timezone_id='UTC')
    page.clock.set_fixed_time('2026-04-08T12:00:00Z')  # the day on which the prototype always is
    return page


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
# The same window has to give the same picture, so it is always drawn in the same order (one thread), and each part of it whole.
# Measured in the workflow: without these two, 14 of 240 pictures of one unchanged header differed from the rest; with them none of 240.
STEADY = ['--num-raster-threads=1', '--disable-partial-raster']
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


# Before a picture: nobody points at or edits anything, every face that the region writes with is there, and every picture is decoded.
QUIET = """async sel=>{
 document.activeElement?.blur()
 const all=[document.querySelector(sel),...document.querySelector(sel).querySelectorAll('*')]
 await Promise.all([...new Set(all.map(e=>getComputedStyle(e)).map(s=>`${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`))].map(f=>document.fonts.load(f)))
 await document.fonts.ready
 await Promise.all([...document.images].map(i=>i.decode()))
}"""


def still(page, region, what):
    """Two pictures of a region, each drawn from nothing. Unless they are equal the region moves, and a comparison says nothing."""
    page.mouse.move(0, 0)
    act(page, QUIET, region)
    assert page.evaluate('document.getAnimations().length') == 0, f'{what}: not still, an animation runs'
    pictures = []
    for _ in range(2):
        act(page, AFRESH)
        pictures.append(page.locator(region).first.screenshot())
    return pictures


def still_sees_motion(browser):
    """The check of the check: a box that changes its colour with every frame is not still, and the same box at rest is."""
    page = window(browser, 100, 100)
    page.set_content('<div id="stage"><p style="width:9px;height:9px;background:red"></p></div>')
    first, second = still(page, '#stage', 'a box')
    assert first == second, 'a box at rest counts as moving'
    page.evaluate("()=>{let n=0;const p=document.querySelector('p'),next=()=>{n++;p.style.background=`rgb(${n%256} ${n>>8} 0)`;requestAnimationFrame(next)};next()}")
    first, second = still(page, '#stage', 'a box')
    assert first != second, 'a box that changes counts as still'
    page.close()


def wait_for_pictures(*pages):
    for page in pages: until(page, '[...document.images].every(i=>i.complete)')


def same_region(pictures, ours, theirs, region, what, errors, moving=False):
    pages = ours, theirs
    # Every animation of the styles, one second after its start.
    for page in pages: page.evaluate('document.getAnimations().forEach(a=>{a.pause();a.currentTime=1000})')
    a, b = ours.evaluate(BOXES, region), theirs.evaluate(BOXES, region)
    first = next((f'\n  prototype {y}\n  client    {x}' for x, y in zip(a, b) if x != y), f'{len(b)} and {len(a)} elements')
    assert a == b, f'{what} differs: {first}'
    if moving: return
    (x, again), (y, once_more) = (still(page, region, what) for page in pages)
    restless = [who for who, one, two in (('client', x, again), ('prototype', y, once_more)) if one != two]
    if restless:
        errors.append(f'{what}: not still in the {" and the ".join(restless)}: two pictures of the same window differ')
        return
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
    ours, theirs = pages = [window(browser, width, height, 'no-preference' if moving else 'reduce') for _ in range(2)]
    watch(ours, client, errors)

    def both(region, step=''):
        nonlocal regions
        regions += 1
        same_region(pictures, ours, theirs, region, f'{name} {step} {region}', errors, moving)

    def rest(page):
        page.mouse.move(0, 0)
        page.evaluate('document.activeElement.blur()')

    def keep(step=''):
        if shots: ours.screenshot(path=shots / (name.replace(' ', '-') + step + '.png'))
    try:
        for page, origin in ((ours, client), (theirs, proto + 'index.html')):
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
            pages = [window(browser, width, height) for _ in range(2)]
            ours, theirs = pages
            watch(ours, client, errors)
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
                same_region(pictures, *pages, region, look, errors)
                assert ours.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'{look}: scrolls sideways'
                regions += 1
            for page in pages: page.close()
    want = 2 * len(LIST_WINDOWS) * 23
    assert regions == want, f'{regions} lists were compared, not {want}'
    print(f'lists: {regions} regions compared with the prototype, with the same limits')


# Another device of the same member, and the connection: the check plays them on a pretend server of its own.
OWN_SERVER = """()=>Promise.all([import('/fake/fake.js'),import('/app/registry.js'),import('/app/main.js')]).then(async([{createFake},{startAll},{loadNavigation}])=>{
 window.server=createFake();window.phone=server.device('2'.repeat(32));startAll(server.port);await loadNavigation(server.port)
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
    page.keyboard.type(' ')
    page.wait_for_timeout(100)
    assert page.evaluate(rows) == 10 and page.inner_text('.mailhead h1') == 'Inbox', 'a search of white space'
    key('Backspace')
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
        until(page, 'document.documentElement.scrollWidth<=innerWidth', 5)  # the window draws again for its new size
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


# C08, signing in and out. The built app and page run as they are; only their fake is within reach here, and each call is written down.
def with_fake(page, address, name, offline):
    text = (root / 'dist' / name / 'app/sample.js').read_text()
    given = 'watched((window.fake = createFake()).port)'
    changes = [('createFake().port', given)] if name == 'app' else []
    changes += [('const fake = createFake()', 'const fake = window.fake = createFake()'), ('return page\n', 'return watched(page)\n')]
    if offline: changes.append((given, '(window.fake = createFake(), fake.offline(true), watched(fake.port))'))
    for old, new in changes:
        assert text.count(old) == 1, old
        text = text.replace(old, new)
    text += "\nconst watched = port => new Proxy(port, { get: (_, k) => typeof port[k] !== 'function' ? port[k] : a => { calls.push(k); return window.hold ? hold.then(() => port[k](a)) : port[k](a) } })\n"
    # A frozen target would forbid the proxy to answer with another function.
    text = text.replace('new Proxy(port,', 'new Proxy({ ...port },')
    page.add_init_script("window.calls=[];window.dropped=[];for(const f of ['removeItem','clear'])Storage.prototype[f]=()=>dropped.push(f);indexedDB.deleteDatabase=()=>dropped.push('deleteDatabase')")
    page.route('**/app/sample.js', lambda r: r.fulfill(body=text, content_type='text/javascript'))
    page.goto(address)


MEMBER = "document.querySelectorAll('#app .label').length+(document.querySelector('.profile img')||document.querySelector('.profile')?.innerText?1:0)"
OPEN = "!document.querySelector('.gate')&&document.querySelectorAll('#app .label').length===4"


def quiet(page):
    """Waits until no card asks the server any more: the lists (C05) load after the window has opened."""
    before = None
    while before != (now := page.evaluate('calls.length')):
        before = now
        page.wait_for_timeout(300)


def session(browser, app_origin, page_origin, errors):
    said = []

    def fresh(name='app', width=1280, height=800, offline=False, dark=False):
        origin = app_origin if name == 'app' else page_origin
        page = browser.new_page(viewport={'width': width, 'height': height}, reduced_motion='reduce')
        watch(page, origin, errors)
        page.on('console', lambda m: said.append(m.text))
        page.clock.install()
        with_fake(page, origin + ('?theme=dark' if dark else ''), name, offline)
        if not offline: ready(page)
        # News (C05) tell of the end of a session before the notice does, so this check has a server without them; `session_news` has them.
        page.evaluate("fake.capability('news',false)")
        return page

    def gate(page, title):
        until(page, f"document.querySelector('.gate h1')?.textContent==={title!r}")

    def alert(page, text, where='.gate'):
        until(page, f"document.querySelector('{where} [role=alert]')?.textContent.startsWith({text!r})")

    def notice(page, text):
        until(page, f"document.querySelector('#notice').textContent.startsWith({text!r})")

    def leave(page):
        page.click('[data-do=profile]')
        page.click('.dialog [data-do=signOut]')

    def type_password(page, password):
        page.fill('.gate input', password)
        page.keyboard.press('Enter')

    def nowhere(page, *secrets):
        left = page.evaluate("[document.documentElement.outerHTML,...[...document.querySelectorAll('input')].map(i=>i.value),location.href,JSON.stringify(history.state),JSON.stringify({...localStorage}),JSON.stringify({...sessionStorage}),document.cookie].join(' ')")
        for secret in secrets: assert secret not in left + ' '.join(said), 'a password was left behind'

    def count(page, name):
        return page.evaluate(f"calls.filter(c=>c==='{name}').length")

    # Signing out drops the member from the window and from its memory, also what a card holds and what is still on its way.
    page = fresh()
    page.evaluate("""async()=>{
      const {onForget}=await import('/app/state.js'),{loadNavigation}=await import('/app/main.js')
      onForget(()=>{window.told=(window.told??0)+1})
      const late=new Promise(go=>{window.letGo=go})
      window.loading=loadNavigation({sessionGet:async()=>{await late;return {name:'Late',address:'late@example.com'}},mailboxGet:async()=>({list:[]})})
    }""")
    assert page.evaluate(MEMBER) == 5, 'the member is not in the window'
    leave(page)
    gate(page, 'Welcome back')
    page.evaluate('async()=>{letGo();await loading}')
    state = page.evaluate("import('/app/state.js').then(({state})=>({me:state.me,boxes:state.mailboxes.length,counts:Object.keys(state.counts).length,told:window.told}))")
    assert state == {'me': {'name': '', 'address': ''}, 'boxes': 0, 'counts': 0, 'told': 1}, state
    assert page.evaluate(MEMBER) == 0, 'the member is still in the window'
    # The gate stays, by Escape and by its other buttons, and holds the keyboard.
    page.keyboard.press('Escape')
    page.click('.gate [data-do=recover]')
    page.click('.gate [data-do=gateTheme]')
    gate(page, 'Welcome back')
    page.focus('.gate input')
    for want in ('BUTTON', 'recover', 'join', 'gateTheme', 'INPUT'):
        page.keyboard.press('Tab')
        assert page.evaluate("document.activeElement.dataset.do??document.activeElement.tagName") == want, f'Tab does not reach {want}'
        # The prototype marks the field by its border and a shadow, all else by an outline.
        assert page.evaluate("(s=>s.outlineStyle!=='none'||s.boxShadow!=='none')(getComputedStyle(document.activeElement))"), f'no mark of the focus on {want}'

    # A wrong password, a wait, no answer: said in the form, the field is empty, and nothing is tried again by itself.
    type_password(page, 'wrong-secret-1')
    alert(page, 'Wrong password. Try again.')
    assert page.evaluate('document.activeElement.name') == 'password'
    nowhere(page, 'wrong-secret-1')
    page.evaluate("fake.refuse('login','rateLimit',{retryAfter:137})")
    before = count(page, 'login')
    type_password(page, 'sample password')
    alert(page, 'Too many attempts. Try again in 2 minutes 17 seconds.')
    page.clock.fast_forward(600_000)
    page.wait_for_timeout(200)
    assert count(page, 'login') == before + 1, 'a login was tried again by itself'
    gate(page, 'Welcome back')
    nowhere(page, 'sample password')
    page.evaluate("fake.loseAnswer('login',{ran:false})")
    type_password(page, 'sample password')
    alert(page, 'The server did not answer. Try again.')
    type_password(page, 'sample password')
    until(page, OPEN)
    nowhere(page, 'sample password')

    # A logout that did not happen, or that nobody knows of, leaves the mailbox open and says so.
    for ran in ('false', 'true'):
        page.evaluate("fake.loseAnswer('logout',{ran:%s})" % ran)
        leave(page)
        notice(page, 'The server did not answer. We do not know whether you are signed out.')
        assert page.evaluate(MEMBER) == 5
        page.click('#notice button')
        gate(page, 'Welcome back')
        type_password(page, 'sample password')
        until(page, OPEN)
    page.evaluate("fake.refuse('logout','rateLimit',{retryAfter:60})")
    leave(page)
    notice(page, 'You are still signed in. Too many attempts. Try again in 1 minute.')

    # A new password: the old one first, and "not known" is never "failed".
    def change(current, new, again=None):
        for name, value in (('current', current), ('fresh', new), ('again', again or new)): page.fill(f'.dialog [name={name}]', value)
        page.keyboard.press('Enter')
    page.click('[data-do=profile]')
    page.click('.dialog [data-do=newPassword]')
    quiet(page)
    before = page.evaluate('calls.length')
    change('sample password', 'new-secret-22', 'new-secret-23')
    alert(page, 'The two new passwords are not the same.', '.dialog')
    assert page.evaluate('calls.length') == before, 'something was sent'
    change('wrong-secret-1', 'new-secret-22')
    alert(page, 'The current password is wrong.', '.dialog')
    assert count(page, 'passwordSet') == 0
    page.evaluate("fake.refuse('passwordSet','weakPassword')")
    change('sample password', 'new-secret-22')
    alert(page, 'This password is too weak.', '.dialog')
    page.evaluate("fake.refuse('passwordSet','rateLimit',{retryAfter:75})")
    change('sample password', 'new-secret-22')
    alert(page, 'Your password has not changed. Too many attempts. Try again in 1 minute 15 seconds.', '.dialog')
    page.evaluate("fake.loseAnswer('passwordSet',{ran:true})")
    change('sample password', 'new-secret-22')
    alert(page, 'The server did not answer. We do not know yet whether the password changed.', '.dialog')
    nowhere(page, 'new-secret-22', 'sample password')
    # The member closes the dialog while the call runs: the answer is still told.
    page.evaluate("fake.loseAnswer('passwordSet',{ran:false})")
    for name, value in (('current', 'new-secret-22'), ('fresh', 'new-secret-33'), ('again', 'new-secret-33')): page.fill(f'.dialog [name={name}]', value)
    page.evaluate("document.querySelector('.dialog form').requestSubmit();document.querySelector('.dialog [data-do=close]').click()")
    notice(page, 'The server did not answer. We do not know yet whether the password changed.')
    page.click('[data-do=profile]')
    page.click('.dialog [data-do=newPassword]')
    change('new-secret-22', 'new-secret-33')
    notice(page, 'Your password has changed')
    assert page.query_selector('.dialog') is None and page.evaluate('document.activeElement.dataset.do') == 'profile', 'the focus did not go back'
    nowhere(page, 'new-secret-22', 'new-secret-23', 'new-secret-33', 'sample password')
    leave(page)
    gate(page, 'Welcome back')
    type_password(page, 'new-secret-33')
    until(page, OPEN)

    # Suspended: the window is covered, and "Try again" opens it once the server says so.
    quiet(page)
    page.evaluate('fake.suspend(true)')
    leave(page)
    gate(page, 'Account suspended')
    alert(page, 'You are still signed in.')
    page.keyboard.press('Enter')
    page.wait_for_timeout(200)
    gate(page, 'Account suspended')
    page.evaluate('fake.suspend(false)')
    page.keyboard.press('Enter')
    until(page, OPEN)

    # What does not end every screen is the caller's: `refused` says no, and covers nothing.
    for error in ("{type:'limit'}", "{type:'notKnown'}", "{type:'forbidden'}", "new TypeError('a bug')"):
        assert page.evaluate("import('/app/registry.js').then(({refused})=>refused(%s))" % error) is False, error
    assert page.evaluate("import('/app/registry.js').then(({refused})=>refused(new TypeError('a bug'),true))") is False
    assert page.evaluate(OPEN)

    # Removed: no call follows, so no key, token or stored thing is deleted, and nothing of the member stays in the window.
    quiet(page)
    page.evaluate('fake.revoke()')
    asked = page.evaluate("async()=>{const {refused}=await import('/app/registry.js');calls.length=0;try{await fake.port.sessionGet()}catch(e){return [e.type,refused(e),refused(e)]}}")
    assert asked == ['deviceRevoked', True, True], asked
    gate(page, 'This device was removed')
    page.wait_for_timeout(200)
    assert page.evaluate('[calls.length,dropped.length]') == [0, 0], page.evaluate('[calls,dropped]')
    assert page.evaluate(MEMBER) == 0
    page.keyboard.press('Enter')
    page.wait_for_timeout(200)
    gate(page, 'This device was removed')
    asked = page.evaluate('[...calls,...dropped]')
    assert asked and set(asked) <= {'sessionGet', 'mailboxGet', 'encryptedEmailQuery'}, asked
    page.close()

    # A second refusal keeps what is typed. A login of a removed device: the port gives no reason, so the page gives none.
    page = fresh()
    leave(page)
    gate(page, 'Welcome back')
    page.fill('.gate input', 'half a pass')
    page.evaluate("import('/app/registry.js').then(({refused})=>refused({type:'signedOut'}))")
    assert page.input_value('.gate input') == 'half a pass'
    page.evaluate('fake.revoke()')
    type_password(page, 'sample password')
    gate(page, 'This device is not accepted')
    page.close()

    # No connection from the start.
    page = fresh(offline=True)
    gate(page, 'No connection')
    page.wait_for_timeout(300)
    assert count(page, 'sessionGet') == 1, 'it was tried again by itself'
    # A page that comes while the mailbox loads is not closed by the end of that load.
    page.evaluate("fake.offline(false);window.hold=new Promise(go=>{window.letGo=go});0")  # the 0: a promise as the last value would be waited for
    page.keyboard.press('Enter')
    page.evaluate("import('/app/registry.js').then(({refused})=>refused({type:'accountSuspended'}))")
    page.evaluate('letGo();delete window.hold')
    until(page, "document.querySelectorAll('#app .label').length===4")
    page.wait_for_timeout(200)
    gate(page, 'Account suspended')
    page.keyboard.press('Enter')
    until(page, OPEN)
    # A card that throws while it forgets: the others forget all the same, the page of signing in comes, and the error is reported.
    page.evaluate("import('/app/state.js').then(({onForget})=>{window.told=[];onForget(()=>{throw new Error('a broken card')});onForget(()=>told.push(2));onForget(()=>told.push(3))})")
    leave(page)
    gate(page, 'Welcome back')
    assert page.evaluate('told') == [2, 3] and page.evaluate(MEMBER) == 0
    reported = [e for e in errors if 'a broken card' in e]
    assert len(reported) == 1, reported
    errors.remove(reported[0])
    page.close()

    # The page: signing out works, and there is no field for a password and no new password.
    page = fresh('page')
    page.click('[data-do=profile]')
    assert page.query_selector('.dialog [data-do=newPassword]') is None
    page.click('.dialog [data-do=signOut]')
    gate(page, 'Welcome back')
    assert page.query_selector('.gate input') is None and 'Not built yet' in page.inner_text('.gate')
    assert page.evaluate(MEMBER) == 0 and page.evaluate('localStorage.length') == 0
    wait_for_pictures(page)
    if shots: page.screenshot(path=shots / 'c08-page-sign-in.png')
    page.close()

    # Every page of the gate and both dialogs, wide and narrow, light and dark: they fit, and the button is in the window.
    for width, height in ((1280, 800), (360, 780)):
        for dark in (False, True):
            page = fresh(width=width, height=height, dark=dark)
            for step in ('profile', 'newPassword', 'signedOut', 'deviceRevoked', 'accountSuspended', 'forbidden', 'keyNotAccepted', 'notKnown', 'rateLimit', 'serverFail'):
                if step in ('profile', 'newPassword'): page.evaluate("name=>import('/app/main.js').then(m=>{m.action(name)})", step)
                else: page.evaluate("type=>import('/app/registry.js').then(({refused})=>refused({name:'PortError',type,retryAfter:137},true))", step)
                page.wait_for_selector('.dialog' if step in ('profile', 'newPassword') else '.gate')
                wait_for_pictures(page)
                if shots: page.screenshot(path=shots / f'c08-{step}-{width}-{"dark" if dark else "light"}.png')
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.gateBox,.authBody,.dialog')].every(e=>e.scrollWidth<=e.clientWidth)"), f'{step} {width}: scrolls sideways'
                if step != 'profile': assert page.evaluate("document.querySelector('#panel .primary').getBoundingClientRect().bottom<=innerHeight"), f'{step} {width}: the button is outside'
            page.close()
    print('session: sign in, sign out, new password, removed, suspended and no connection work, and no password is left behind')


def session_news(browser, origin, errors):
    """With news the window learns by itself that the session has ended and that the device was removed. "Check mail" finds a suspension,
    and the letters come again after it."""
    page = browser.new_page(viewport={'width': 1280, 'height': 800}, reduced_motion='reduce')
    watch(page, origin, errors)
    with_fake(page, origin, 'app', False)
    ready(page)
    rows = "document.querySelectorAll('.mails .row').length===11"

    def gate(title):
        until(page, f"document.querySelector('.gate h1')?.textContent==={title!r}")

    def opened():
        until(page, OPEN)
        until(page, rows)
        quiet(page)
    opened()
    # The answer to the logout is lost, but it did happen.
    page.evaluate("fake.loseAnswer('logout',{ran:true})")
    page.click('[data-do=profile]')
    page.click('.dialog [data-do=signOut]')
    gate('Welcome back')
    assert page.evaluate(MEMBER) == 0
    page.fill('.gate input', 'sample password')
    page.keyboard.press('Enter')
    opened()
    page.evaluate('fake.suspend(true)')
    page.click('[data-do=check]')
    gate('Account suspended')
    page.evaluate('fake.suspend(false)')
    page.keyboard.press('Enter')
    opened()
    assert page.query_selector('.queueNote') is None, 'the list still says that it could not be loaded'
    page.evaluate('fake.revoke()')
    gate('This device was removed')
    assert page.evaluate(MEMBER) == 0 and page.evaluate('dropped.length') == 0
    page.close()
    print('session with news: a logout and a removal show by themselves, and the letters come again after a suspension')


def session_look(browser, app_origin, page_origin, proto, errors):
    """The gate with its form, and the workspace dialog, against the prototype's without the rows that ours cannot have.
    The picture beside the form is among the regions of C04."""
    regions, pictures = 0, browser.new_page()
    for dark in (False, True):
        for width, height in ((1440, 920), (360, 780)):
            query = '?platform=web&view=mail' + ('&theme=dark' if dark else '')
            for origin, region in ((app_origin, '.authBody'), (page_origin, '.dialog')):
                ours, theirs = pages = [window(browser, width, height) for _ in range(2)]
                watch(ours, origin, errors)
                for page, address in ((ours, origin), (theirs, proto + 'index.html')):
                    page.goto(address + query)
                    ready(page)
                    page.click('[data-do=profile]')
                    if region == '.authBody':
                        page.click('.dialog [data-do=signOut]')
                        page.wait_for_selector('.gate form')
                if region == '.authBody':
                    theirs.evaluate("""()=>{
                      document.querySelectorAll('.endpoint,label:has(.username),.badges,.explore').forEach(e=>e.remove())
                      const field=document.querySelector('.gate label'),input=field.querySelector('input')
                      field.firstChild.data='Password';input.value='';input.readOnly=false;input.removeAttribute('aria-label')
                    }""")
                else:
                    theirs.evaluate("""([name,address])=>{
                      document.querySelector('.dialog [data-do="office:overview"]')?.remove()
                      document.querySelector('.callout strong').textContent=name;document.querySelector('.callout small').textContent=address
                    }""", ours.evaluate("[...document.querySelectorAll('.callout strong,.callout small')].map(e=>e.textContent)"))
                for page in pages:
                    page.mouse.move(0, 0)
                    page.evaluate("document.activeElement.blur();document.querySelector('.panes').style.visibility='hidden'")
                wait_for_pictures(*pages)
                same_region(pictures, ours, theirs, region, f'C08 {width} {"dark" if dark else "light"} {region}', errors)
                regions += 1
                for page in pages: page.close()
    assert regions == 8, regions
    print(f'look of C08: {regions} regions compared with the prototype, with the same limits')


if shots: shots.mkdir(parents=True, exist_ok=True)
servers, errors = [], []
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=STEADY)
        for name in ('page', 'app'):
            server, origin = serve(root / 'dist' / name, policy)
            servers.append(server)
            load(browser, origin, name, errors)
            if name == 'page': page_origin = origin
            else: app_origin = origin
        keyboard(browser, page_origin, errors)
        flight(browser, page_origin, errors)
        server, proto = serve(root / 'prototype')
        servers.append(server)
        letters(browser, page_origin, errors)
        session(browser, app_origin, page_origin, errors)
        session_news(browser, app_origin, errors)
        still_sees_motion(browser)
        session_look(browser, app_origin, page_origin, proto, errors)
        compare(browser, page_origin, proto, errors)
        lists(browser, page_origin, proto, errors)
        browser.close()
finally:
    for server in servers: server.shutdown()
    for error in errors: print(error)
assert not errors, f'{len(errors)} errors, listed above'
print('no error in the console, no failed request, no other host')
