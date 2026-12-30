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


# A fake server of the check's own, so that it can play what a server does.
FAKE = """async()=>{
 const {createFake}=await import('/fake/fake.js'),{sample}=await import('/fake/sample.js')
 window.write=await import('/mail/write/screen.js')
 window.fake=createFake({data:{...sample(),now:Math.floor(Date.now()/1000)}})
 const page=fake.browser(),{password}=fake
 await fake.port.login({password})
 await fake.port.webAccessSet({on:true})
 const {picture}=await page.webLogin({login:'jamie',password,remember:false,way:'device'})
 await fake.port.webRequest({picture})
 await fake.port.webApprove({remember:false})
 await page.webCollect()
 write.open(page)
 window.submissions=async()=>(await page.emailSubmissionGet({ids:null})).list
 const {render}=await import('/app/frame.js');render()
}"""
SECRET = 'The blue door behind the tea shop'


def sending(browser, origin, errors):
    """Writes, sends, stops and repeats letters (C07)."""
    page = browser.new_page(viewport={'width': 1280, 'height': 800})
    watch(page, origin, errors)
    said, key = [], page.keyboard.press
    page.on('console', lambda m: said.append(m.text))

    def shot(name):
        if shots: page.screenshot(path=shots / f'{name}.png')

    def notice(text):
        until(page, f"document.querySelector('#notice').textContent.includes({text!r})")
        assert SECRET not in page.inner_text('#notice'), 'a notice has the text of a letter'

    def begin():
        page.goto(origin)
        ready(page)
        page.evaluate(FAKE)

    def fill(to='hana.mori@example.com', subject='Kyoto'):
        page.fill('[name=to]', to)
        page.fill('[name=subject]', subject)
        page.fill('[name=body]', SECRET)

    def send(skip=True):
        page.evaluate(ACT, 'compose')
        fill()
        page.click('#composeForm [type=submit]')
        page.wait_for_selector('.journey')
        if skip:
            page.click('[data-do=skipFlight]')
            notice('Waiting to be sent')

    def play(state, failure=None):
        page.evaluate("async([s,f])=>{const [{id}]=(await submissions()).filter(x=>x.state!=='unknown');fake.settle(id,s,f)}", [state, failure])
        page.evaluate('write.askStates()')  # what the timer does every 5 s

    def known(text, again):
        until(page, f"document.querySelector('.queueNote')?.textContent.includes({text!r})")
        assert (page.query_selector('[data-do^="sendAgain:"]') is not None) == again, f'{text}: "Send again" is wrong'

    # The editor by keyboard.
    begin()
    page.focus('aside [data-do=compose]')
    key('Enter')
    page.wait_for_selector('.writer')
    assert page.evaluate('document.activeElement.name') == 'to'
    controls = "[...document.querySelectorAll('.writer button,.writer input,.writer select,.writer textarea')].filter(e=>e.getClientRects().length&&!e.disabled)"
    want = page.evaluate(controls + '.length')
    page.focus('.writer [data-do=close]')
    seen = [page.evaluate(controls + '.indexOf(document.activeElement)')]
    for _ in range(want - 1):
        key('Tab')
        seen.append(page.evaluate(controls + '.indexOf(document.activeElement)'))
        assert page.evaluate("(s=>s.outlineStyle!=='none'||s.boxShadow!=='none'||document.activeElement.matches('.editor:focus-within *'))(getComputedStyle(document.activeElement))"), 'no mark of the focus'
    assert seen == list(range(want)), f'editor: Tab goes {seen}'
    assert page.evaluate(controls + ".every(e=>e.ariaLabel||e.labels?.length||e.innerText.trim())"), 'a control of the editor has no name'
    key('Tab')
    assert page.evaluate(controls + '.indexOf(document.activeElement)') == 0, 'Tab leaves the editor'
    key('Escape')
    assert page.query_selector('.dialog') is None and page.evaluate(ACTIVE) == 'compose', 'an empty editor closes and gives the focus back'
    # Files, formatting, a draft.
    key('Enter')
    fill()
    page.press('[name=body]', 'ControlOrMeta+a')
    page.click('[data-do="format:bold"]')
    assert page.input_value('[name=body]') == f'**{SECRET}**'
    page.set_input_files('#upload', [{'name': f'{n}.txt', 'mimeType': '', 'buffer': b'x'} for n in ('one', '<b>two')])
    page.wait_for_selector('[data-do="detach:1"]')
    page.click('[data-do="detach:0"]')
    assert page.inner_text('#attached').strip() == '<b>two.txt'
    page.click('[data-do=copies]')
    page.fill('[name=bcc]', 'leo.bennett@example.com')
    page.click('[data-do=copies]')
    assert page.is_visible('[name=bcc]'), 'a hidden field has an address'
    key('Escape')
    notice('Draft saved')
    assert page.inner_text('.sel strong') == 'To: hana.mori@example.com' and page.inner_text('aside [data-do="folder:Drafts"] b') == '1'
    assert page.evaluate(ACTIVE).startswith('openOwn:'), 'the focus is not on the draft'
    assert page.evaluate('localStorage.length+sessionStorage.length') == 0
    shot('draft')
    # Sending, and "Undo" in the flight.
    page.click('[data-do^=editDraft]')
    page.click('#composeForm [type=submit]')
    page.wait_for_selector('.journey canvas')
    assert page.inner_text('.flightFoot small') == 'Waiting to be sent' and page.inner_text('[data-do=undoFlight]') == 'Undo'
    page.wait_for_timeout(1500)
    shot('sending')
    page.click('[data-do=undoFlight]')
    page.wait_for_selector('.writer')
    assert page.inner_text('.dialoghead h2') == 'Edit your letter' and page.input_value('[name=body]') == f'**{SECRET}**'
    assert page.input_value('[name=bcc]') == 'leo.bennett@example.com' and '<b>two' in page.inner_text('#attached')
    assert page.evaluate('submissions()') == []
    # The end of the flight changes nothing.
    page.click('#composeForm [type=submit]')
    page.wait_for_selector('.journey')
    before = page.evaluate('submissions()')
    until(page, "document.querySelector('.journey')===null")
    notice('Waiting to be sent')
    assert page.evaluate('submissions()') == before and len(before) == 1 and before[0]['state'] == 'held'
    assert page.inner_text('aside [data-do="folder:Drafts"]').strip() == 'Drafts'
    # A state that changes under the flight.
    page.click('#notice [data-do=undo]')
    page.wait_for_selector('.writer')
    page.click('#composeForm [type=submit]')
    page.wait_for_selector('.journey')
    page.evaluate('fake.advance(60)')
    play('sending')
    until(page, "document.querySelector('.flightFoot small')?.textContent==='Being sent'&&!document.querySelector('[data-do=undoFlight]')")
    begin()
    send()
    # The states.
    known('Waiting to be sent', False)
    shot('waiting')
    play('failed', 'keyExpired')
    known('Not sent: it waited too long', True)
    begin()
    send()
    page.click('#notice [data-do=undo]')
    page.wait_for_selector('.writer')
    page.click('#composeForm [type=submit]')
    page.click('[data-do=skipFlight]')
    page.evaluate('fake.advance(60)')
    play('sending')
    notice('Being sent')
    assert page.query_selector('#notice button') is None, 'the notice offers "Undo" for a letter that is being sent'
    known('Being sent. We do not know yet whether it went out.', False)
    assert page.query_selector('[data-do^=undoSend]') is None
    play('unknown')
    known('Unknown: nobody can tell whether this letter went out.', True)
    shot('unknown')
    first = page.evaluate('submissions()')[0]['id']
    page.focus('[data-do^="sendAgain:"]')
    key('Enter')
    page.wait_for_selector('.dialog')
    page.wait_for_timeout(400)
    assert 'may arrive twice' in page.inner_text('.dialog')
    shot('send-again')
    key('Escape')
    assert page.evaluate(ACTIVE).startswith('sendAgain:') and len(page.evaluate('submissions()')) == 1
    key('Enter')
    page.click('[data-do^=sendAgainNow]')
    page.click('[data-do=skipFlight]')
    ids = [s['id'] for s in page.evaluate('submissions()')]
    assert len(ids) == 2 and first in ids, 'the letter was not sent again with a new id'
    page.click(f'[data-do="openOwn:{first}"]')
    known('You sent it again.', False)
    for end, text, again in ((('delivered', None), 'Sent.', False), (('failed', 'refused'), 'Not sent: your mail server refused it.', True),
                             (('failed', 'undelivered'), 'At least one person did not get this letter.', False)):
        begin()
        send()
        page.evaluate('fake.advance(60)')
        play('sending')
        play(*end)
        known(text, again)
    # A lost answer.
    begin()
    page.evaluate("fake.loseAnswer('emailSubmissionSet',{ran:true})")
    page.evaluate(ACT, 'compose')
    fill()
    page.click('#composeForm [type=submit]')
    known('We do not know yet whether the server has this letter.', False)
    assert page.query_selector('.journey') is None and 'sent' not in page.inner_text('.sel .snippet').lower()
    shot('not-known')
    page.evaluate(ACT, 'askStates')
    known('Waiting to be sent', False)
    assert len(page.evaluate('submissions()')) == 1
    # What the server or this window refuses stays in the editor.
    page.evaluate(ACT, 'compose')
    fill(', '.join(f'p{i}@example.com' for i in range(100)))
    page.click('#composeForm [type=submit]')
    notice('A letter can go to 100 addresses')
    page.fill('[name=to]', 'hana.mori@example.com')
    page.evaluate('fake.storageFull(true)')
    page.click('#composeForm [type=submit]')
    notice('Your storage is full. Nothing was sent.')
    assert page.input_value('[name=body]') == SECRET and len(page.evaluate('submissions()')) == 1
    page.evaluate('fake.storageFull(false)')
    # Later.
    page.click('[data-do=schedule]')
    page.fill('[name=when]', '2020-01-01T10:00')
    page.click('#composeForm [type=submit]')
    notice('Choose a future date')
    page.check('[name=soon]')
    page.click('#composeForm [type=submit]')
    notice('Scheduled ·')
    until(page, "document.querySelector('.queueNote')?.textContent.includes('Sends ')")
    assert page.inner_text('aside [data-do="folder:Scheduled"] b') == '1'
    shot('scheduled')
    page.click('.queueNote [data-do^=undoSend]')
    notice('Moved to Drafts')
    # Answering the letter that is open.
    page.evaluate("async()=>{const {change}=await import('/app/state.js');change({letter:(await fake.port.encryptedEmailQuery({})).ids[0]})}")
    page.evaluate(ACT, 'reply')
    page.wait_for_selector('.writer')
    assert (page.input_value('[name=to]'), page.input_value('[name=subject]')) == ('hana.mori@example.com', 'Re: A weekend in Kyoto')
    key('Escape')
    page.evaluate(ACT, 'forward')
    page.wait_for_selector('.writer')
    assert page.input_value('[name=subject]') == 'Fwd: A weekend in Kyoto' and 'Forwarded message from Hana Mori' in page.input_value('[name=body]')
    # A page over the whole window (C08) takes the place of the editor. The letter is a draft then, whether it was being handed over or not.
    for handing in (False, True):
        begin()
        page.evaluate(ACT, 'compose')
        fill()
        page.evaluate("name=>fake.refuse(name,'accountSuspended')", 'emailSubmissionSet' if handing else 'mailboxGet')
        if handing: page.click('#composeForm [type=submit]')
        else: page.evaluate("async()=>{const {refused}=await import('/app/registry.js');await fake.port.mailboxGet({}).catch(refused)}")
        page.wait_for_selector('.gate')
        assert page.query_selector('.writer') is None
        until(page, "document.querySelector('aside [data-do=\"folder:Drafts\"] b')?.textContent==='1'")
        page.evaluate("import('/ui/dialog.js').then(d=>d.close())")
        page.evaluate(ACT, 'folder:Drafts')
        page.click('[data-do^=editDraft]')
        assert page.input_value('[name=body]') == SECRET and page.input_value('[name=to]') == 'hana.mori@example.com'
    # A letter that the server takes while such a page is open neither closes that page nor flies over it.
    begin()
    page.evaluate(ACT, 'compose')
    fill()
    page.evaluate("async()=>{const {cover}=await import('/account/session/session.js');document.querySelector('#composeForm').requestSubmit();cover('accountSuspended','Suspended','','')}")
    until(page, "submissions().then(all=>all.length===1)")
    page.wait_for_timeout(300)
    assert page.query_selector('.gate') and page.query_selector('.journey') is None, 'a letter on its way took the page away'
    assert page.inner_text('aside [data-do="folder:Drafts"]').strip() == 'Drafts', 'a letter on its way is a draft as well'
    # The end of the session drops the drafts and the letters, in the app as well.
    for app in (True, False):
        begin()
        if app: page.evaluate('write.open(fake.port)')
        page.evaluate(ACT, 'compose')
        fill()
        key('Escape')
        notice('Draft saved')
        page.evaluate(ACT, 'compose')
        fill()
        page.evaluate("async()=>{const s=await import('/app/state.js'),{render}=await import('/app/frame.js'),{close}=await import('/ui/dialog.js');s.forget();close();s.change({folder:'Drafts'});render()}")
        assert SECRET not in page.content() and page.query_selector('.row') is None, 'something of a letter stayed'
    # A revoked device loses its unsent drafts, at once.
    begin()
    page.evaluate('write.open(fake.port)')
    page.evaluate(ACT, 'compose')
    fill()
    key('Escape')
    notice('Draft saved')
    page.evaluate('fake.revoke()')
    page.evaluate('write.askStates()')
    page.wait_for_selector('.gate')
    page.evaluate("async()=>{(await import('/ui/dialog.js')).close();(await import('/app/state.js')).change({folder:'Drafts'});(await import('/app/frame.js')).render()}")
    assert SECRET not in page.content() and page.query_selector('.row') is None, 'a revoked device kept a draft'
    assert not any(SECRET in line for line in said), 'the text of a letter is in a log'
    # A narrow window.
    page.set_viewport_size({'width': 360, 'height': 780})
    begin()
    send()
    assert page.evaluate(ACTIVE) == 'back', 'the way back has no focus'
    for step in (None, 'compose'):
        if step: page.evaluate(ACT, step)
        assert page.evaluate("[document.documentElement,...document.querySelectorAll('.dialog,.letter,.mails')].every(e=>e.scrollWidth<=e.clientWidth)"), 'scrolls sideways'
    assert page.evaluate('localStorage.length+sessionStorage.length') == 0
    # A draft is lost with the window, so the page tells the browser to ask first. Whether the browser does is not checked here.
    leaving = "dispatchEvent(new Event('beforeunload',{cancelable:true}))"
    fill()
    assert not page.evaluate(leaving), 'what stands in the editor goes without a question'
    key('Escape')
    notice('Draft saved')
    assert not page.evaluate(leaving), 'a draft goes without a question'
    page.click('[data-do^=dropDraft]')
    assert page.evaluate(leaving), 'a question for nothing'
    page.close()
    print('sending: editor, drafts, undo, every state, "send again", a lost answer and a later time')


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
 if(a.width!==b.width||a.height!==b.height)return [255,-1,'other sizes']
 let far=0,count=0,x0=1/0,y0=1/0,x1=0,y1=0
 for(let i=0;i<a.data.length;i+=4){
  const d=Math.max(...[0,1,2].map(k=>Math.abs(a.data[i+k]-b.data[i+k])))
  if(d){const p=i/4,x=p%a.width,y=(p-x)/a.width;count++;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}
  far=Math.max(far,d)
 }
 return [far,count,`from ${x0},${y0} to ${x1},${y1} of ${a.width}x${a.height}`]
}"""


# Both windows are drawn from nothing before a picture, so that both have the same history.
AFRESH = """async()=>{
 const frames=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))),stage=document.querySelector('#stage').style
 stage.display='none';await frames();stage.display='';await frames()
}"""


def wait_for_pictures(*pages):
    for page in pages: until(page, '[...document.images].every(i=>i.complete)')


ACT = "name=>import('/app/main.js').then(m=>m.action(name))"
# What C07 changes in the editor, made the same in the prototype: one sender, no contacts, no "Encrypt body" yet, and two texts.
WRITER = """()=>{
 const sender=document.querySelector('[name=sender]')
 sender.replaceChildren(sender.options[0])
 sender.options[0].textContent='jamie.rivera@example.com'
 document.querySelector('[name=secure]').disabled=true
 document.querySelector('.foot small').textContent='Drafts stay on this device until you close this window'
 document.querySelector('.schedule small').textContent='We send it at this time. At most 7 days ahead.'
}"""


# Before a picture of the editor: the fonts and pictures are there, no animation runs, and no field has the focus or a caret.
STILL = """async()=>{
 document.activeElement.blur()
 for(const e of document.querySelectorAll('.dialog :is(input,textarea,select)'))e.style.caretColor='transparent'
 await document.fonts.ready
 await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))
 const ends=a=>a.playState==='running'&&a.effect.getComputedTiming().endTime<Infinity
 await Promise.all(document.getAnimations().filter(ends).map(a=>a.finished.catch(()=>{})))
}"""


def writer(ours, theirs, pages, both, rest, keep, wide):
    """The folder Drafts and the editor of C07 against the prototype's."""
    def act(name):
        ours.evaluate(ACT, name)
        theirs.evaluate('name=>action(name)', name)
        for page in pages: rest(page)
    for page in pages: page.keyboard.press('Escape')
    # The gate cannot be dismissed, so both begin again.
    for page in pages:
        page.reload()
        ready(page)
    act('folder:Drafts')
    # Neither a filter, a star, a label nor an answer works on a draft.
    theirs.evaluate("document.querySelectorAll('.quickfilters,.row .tool,.headline .tool,.headline .tag,.sender .tool,.letterMeta button').forEach(e=>e.remove())")
    wait_for_pictures(*pages)
    both('.mails', 'Drafts')
    keep('-drafts')
    if wide: both('.copy p', 'Drafts')
    act('folder:Scheduled')
    theirs.evaluate("document.querySelectorAll('.quickfilters').forEach(e=>e.remove())")
    wait_for_pictures(*pages)
    both('.mails', 'Scheduled')
    act('compose')
    theirs.evaluate(WRITER)
    for page in pages: page.evaluate("document.querySelector('#addresses').replaceChildren()")
    for page in pages: page.evaluate("document.querySelector('.panes').style.visibility='hidden'")
    for page in pages: page.evaluate(STILL)
    both('.dialog', 'editor')
    keep('-editor')
    for page in pages:
        page.fill('[name=body]', '**Kyoto** and *tea*\n__Friday__ ~~Monday~~')
        for step in ('copies', 'schedule', 'format:preview'): page.click(f'[data-do="{step}"]')
        rest(page)
        page.evaluate(STILL)
    both('.dialog', 'editor with everything open')
    keep('-editor-open')


def same_region(pictures, ours, theirs, region, what, errors, moving=False):
    pages = ours, theirs
    # Every animation of the styles, one second after its start.
    for page in pages: page.evaluate('document.getAnimations().forEach(a=>{a.pause();a.currentTime=1000})')
    a, b = ours.evaluate(BOXES, region), theirs.evaluate(BOXES, region)
    first = next((f'\n  prototype {y}\n  client    {x}' for x, y in zip(a, b) if x != y), f'{len(b)} and {len(a)} elements')
    assert a == b, f'{what} differs: {first}'
    if moving: return
    for page in pages: page.evaluate(AFRESH)
    x, y = (page.locator(region).first.screenshot() for page in pages)
    far, count, place = pictures.evaluate(DIFFERENCE, [base64.b64encode(p).decode() for p in (x, y)])
    if far: print(f'{what}: {count} pixels differ, by up to {far} of 255, {place}')
    if far > LIMIT or count > PIXELS:
        if shots:
            (shots / 'client.png').write_bytes(x)
            (shots / 'prototype.png').write_bytes(y)
        errors.append(f'{what}: {count} pixels differ, by up to {far} of 255, {place}')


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
        regions += 1
        same_region(pictures, ours, theirs, region, f'{name} {step} {region}', errors, moving)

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
        if platform == 'web' and width in (1440, 360): writer(ours, theirs, pages, both, rest, keep, wide)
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
    assert (regions, moving) == (150, 50), f'{regions} and {moving} regions were compared, not 150 and 50'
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
                # On a narrow window the client opens no letter by itself, and these two act on the open one.
                if ours.evaluate("document.body.classList.contains('mobile')") and name in ('actions', 'move'):
                    act(ours, "()=>import('/app/state.js').then(s=>s.change({letter:'eE'}))")
                for step in mine:
                    act(ours, CLIENT, step)
                    until(ours, "document.querySelector('.mails').ariaBusy!=='true'")
                for step in mine if other is None else other: theirs.evaluate('cmd=>action(cmd)', step)
                theirs.evaluate(WITHOUT_DEMO)
                # These folders are C07's: neither a filter nor a star works on a draft or on a letter that waits.
                if name in ('Drafts', 'Scheduled'): theirs.evaluate("document.querySelectorAll('.quickfilters,.row .tool').forEach(e=>e.remove())")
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
                ours, theirs = pages = [browser.new_page(viewport={'width': width, 'height': height}, reduced_motion='reduce') for _ in range(2)]
                watch(ours, origin, errors)
                for page, address in ((ours, origin), (theirs, proto + 'index.html')):
                    page.clock.set_fixed_time('2026-04-08T12:00:00')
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
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
        for name in ('page', 'app'):
            server, origin = serve(root / 'dist' / name, policy)
            servers.append(server)
            load(browser, origin, name, errors)
            if name == 'page': page_origin = origin
            else: app_origin = origin
        keyboard(browser, page_origin, errors)
        flight(browser, page_origin, errors)
        sending(browser, page_origin, errors)
        server, proto = serve(root / 'prototype')
        servers.append(server)
        letters(browser, page_origin, errors)
        session(browser, app_origin, page_origin, errors)
        session_news(browser, app_origin, errors)
        session_look(browser, app_origin, page_origin, proto, errors)
        compare(browser, page_origin, proto, errors)
        lists(browser, page_origin, proto, errors)
        browser.close()
finally:
    for server in servers: server.shutdown()
    for error in errors: print(error)
assert not errors, f'{len(errors)} errors, listed above'
print('no error in the console, no failed request, no other host')
