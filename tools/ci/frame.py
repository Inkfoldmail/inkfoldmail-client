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
    # The end of the session leaves nothing on the page.
    page.evaluate("async()=>{const s=await import('/app/state.js'),{render}=await import('/app/frame.js'),{close}=await import('/ui/dialog.js');s.forget();close();s.change({folder:'Drafts'});render()}")
    assert SECRET not in page.content() and page.query_selector('.row') is None, 'something of a letter stayed'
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
    both('.dialog', 'editor')
    keep('-editor')
    for page in pages:
        page.fill('[name=body]', '**Kyoto** and *tea*\n__Friday__ ~~Monday~~')
        for step in ('copies', 'schedule', 'format:preview'): page.click(f'[data-do="{step}"]')
        rest(page)
    both('.dialog', 'editor with everything open')
    keep('-editor-open')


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
        if step.startswith('editor'):  # measurement, to be removed: does one window draw itself twice the same?
            for who, page, first in (('client', ours, x), ('prototype', theirs, y)):
                seen = []
                for _ in range(10):
                    page.evaluate(AFRESH)
                    again = page.locator(region).first.screenshot()
                    seen.append(tuple(pictures.evaluate(DIFFERENCE, [base64.b64encode(p).decode() for p in (first, again)])[:2]))
                print(f'measured {what}: {who} against its own first picture: {seen}')
        far, count, place = pictures.evaluate(DIFFERENCE, [base64.b64encode(p).decode() for p in (x, y)])
        if far: print(f'{what}: {count} pixels differ, by up to {far} of 255, {place}')
        if far > LIMIT or count > PIXELS:
            if shots:
                (shots / 'client.png').write_bytes(x)
                (shots / 'prototype.png').write_bytes(y)
            errors.append(f'{what}: {count} pixels differ, by up to {far} of 255, {place}')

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
        sending(browser, page_origin, errors)
        server, proto = serve(root / 'prototype')
        servers.append(server)
        compare(browser, page_origin, proto, errors)
        browser.close()
finally:
    for server in servers: server.shutdown()
    for error in errors: print(error)
assert not errors, f'{len(errors)} errors, listed above'
print('no error in the console, no failed request, no other host')
