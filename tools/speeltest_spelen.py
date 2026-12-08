"""Speeltest deel 2: potjes tegen tegenstanders (Tip volgen en willekeurig), puzzelrondjes en alle spelletjes.
Gebruik:  python tools/speeltest_spelen.py 1180x820 [all|games|puzzels|spel]
Geluid staat uit. Screenshots: %TEMP%/sammie-speeltest
Draai niet te veel tests tegelijk: dan wordt klikken traag en komt er vals alarm.
"""
import sys, os, random, tempfile
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace(os.sep, '/')
OUT = os.path.join(tempfile.gettempdir(), 'sammie-speeltest')
os.makedirs(OUT, exist_ok=True)
W, H = (int(x) for x in (sys.argv[1] if len(sys.argv) > 1 else '1180x820').split('x'))
TAG = f'{W}x{H}'
issues = []
log = []
random.seed(7)

INIT = """
document.addEventListener('pointerdown',()=>{},true);
window.speechSynthesis && (window.speechSynthesis.speak = () => {});
window.addEventListener('load', () => {
  try { Sound.say = () => {}; Sound.play = () => {}; } catch (e) {}
  try { const r = BoardView.prototype.render;
    BoardView.prototype.render = function (b, o) { window.__hint = o && o.hint; return r.apply(this, arguments); }; } catch (e) {}
});
"""
def shot(page, name): page.screenshot(path=os.path.join(OUT, f'{TAG}-{name}.png'))
def vis(page, sel):
    l = page.locator(sel); return l.count() > 0 and l.first.is_visible()

def close_modal_promo(page):
    if vis(page, '.promo-btn'):
        page.locator('.promo-btn').first.click(force=True); page.wait_for_timeout(200); return True
    return False

def play_game(page, oi, mode):
    """mode 'tip' = volg de Tip-knop; 'random' = willekeurige zetten (kind dat maar wat doet)"""
    page.evaluate(f'go(Game, {oi})'); page.wait_for_timeout(1200)
    name = page.evaluate(f'FAMILY.opponents[{oi}].name')
    for mv in range(160):
        page.wait_for_timeout(150)
        G = page.evaluate('(() => { const g = window.__game && window.__game(); return g ? { over: g.over, busy: g.busy, turn: g.state.turn, result: g.result } : null })()')
        if G is None: issues.append(f'[potje {name}] geen spelstaat'); return
        if G['over'] or vis(page, '#modal') and not vis(page, '.promo-btn'):
            page.wait_for_timeout(1500)
            txt = page.locator('#modal').inner_text() if vis(page, '#modal') else page.locator('#banner').inner_text()
            log.append(f'potje {name} ({mode}): {mv} zetten, uitslag={G["result"]} | {txt[:90]!r}')
            shot(page, f'10-potje-{name}-{mode}-eind')
            return
        if G['busy'] or G['turn'] != 'w':
            page.wait_for_timeout(400); continue
        if mode == 'tip':
            # eerst de echte Tip-knop (max 5 per potje), daarna rekent het script zelf een goede zet uit
            if page.evaluate('MAX_TIPS - window.__game().hints') > 0:
                page.locator('#hint').click(force=True); page.wait_for_timeout(400)
                h = page.evaluate('window.__game().hint')
                if not h: issues.append(f'[potje {name}] Tip gaf geen zet'); return
            else:
                h = page.evaluate('(() => { const m = AI.hint(window.__game().state); return m && { from: m.from, to: m.to }; })()')
                if not h: page.wait_for_timeout(300); continue
            fr, to = h['from'], h['to']
        else:
            mvj = page.evaluate('(() => { const ms = Chess.legalMoves(window.__game().state); const m = ms[Math.floor(Math.random()*ms.length)]; return m && {from:m.from,to:m.to}; })()')
            if not mvj: page.wait_for_timeout(500); continue
            fr, to = mvj['from'], mvj['to']
        page.locator(f'#bw .sq[data-i="{fr}"]').click(force=True); page.wait_for_timeout(60)
        page.locator(f'#bw .sq[data-i="{to}"]').click(force=True); page.wait_for_timeout(250)
        close_modal_promo(page)
        # pas-op-hulp waarschuwing? kind tikt "toch doen"
        if vis(page, '#modal') and not G['over']:
            btns = page.locator('#modal button')
            t = page.locator('#modal').inner_text()
            if mv < 3 or random.random() < 0.1: log.append(f'  venster in potje {name}: {t[:80]!r}')
            btns.last.click(force=True); page.wait_for_timeout(200)
        if mv == 6: shot(page, f'10-potje-{name}-{mode}-midden')
    log.append(f'potje {name} ({mode}): na 160 zetten niet klaar')

def play_puzzles(page, lv):
    page.evaluate(f'go(Puzzles, {lv})'); page.wait_for_timeout(500)
    for i in range(300):
        page.wait_for_timeout(120)
        if vis(page, '#modal'):
            t = page.locator('#modal').inner_text()
            if close_modal_promo(page): continue
            log.append(f'puzzels niveau {lv}: klaar | {t[:80]!r}'); shot(page, f'11-puzzels{lv}-eind'); return
        if vis(page, '#next'): page.locator('#next').click(force=True); continue
        if vis(page, '#hintBtn'):
            page.evaluate('window.__hint=null')
            page.locator('#hintBtn').click(force=True); page.wait_for_timeout(60)
            page.locator('#hintBtn').click(force=True); page.wait_for_timeout(60)
            h = page.evaluate('window.__hint')
            if h:
                page.locator(f'.board .sq[data-i="{h["from"]}"]').first.click(force=True); page.wait_for_timeout(60)
                page.locator(f'.board .sq[data-i="{h["to"]}"]').first.click(force=True); page.wait_for_timeout(900)
            else: page.wait_for_timeout(400)
    issues.append(f'puzzels niveau {lv}: niet klaar na 300 stappen'); shot(page, f'11-puzzels{lv}-vast')

def start_game(page, btn):
    page.evaluate('go(MiniGames)'); page.wait_for_timeout(300)
    page.locator('#' + btn).click(force=True); page.wait_for_timeout(700)

def monkey(page, btn, name, taps=150):
    start_game(page, btn)
    scr = page.evaluate('window.__screen && window.__screen.name')
    shot(page, f'12-spel-{name}-start')
    for k in range(taps):
        cands = page.locator('.sq, .btn, .quiz-btn, .promo-btn, .tray *, button:not(#back):not(#soundBtn)')
        n = cands.count()
        if n == 0: break
        el = cands.nth(random.randrange(n))
        try:
            if el.is_visible(): el.click(force=True, timeout=500)
        except Exception: pass
        page.wait_for_timeout(60)
        if k == 40: shot(page, f'12-spel-{name}-bezig')
        if page.evaluate('window.__screen && window.__screen.name') != scr:
            start_game(page, btn)
    shot(page, f'12-spel-{name}-na')

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel='msedge', headless=True,
        args=['--mute-audio', '--allow-file-access-from-files'], viewport={'width': W, 'height': H}, has_touch=True)
    ctx.add_init_script(INIT)
    page = ctx.new_page()
    page.on('pageerror', lambda e: issues.append(f'JS-FOUT ({page.evaluate("window.__screen && window.__screen.name")}): {e}'))
    page.on('console', lambda m: m.type == 'error' and issues.append(f'console: {m.text}'))
    page.on('dialog', lambda d: (issues.append(f'browser-dialoog: {d.message}'), d.dismiss()))
    page.goto(f'file:///{ROOT}/index.html'); page.wait_for_timeout(800)

    part = sys.argv[2] if len(sys.argv) > 2 else 'all'
    if part in ('all', 'games'):
        for oi, mode in [(0, 'tip'), (0, 'random'), (1, 'random'), (5, 'tip'), (11, 'tip'), (20, 'tip')]:
            play_game(page, oi, mode)
    if part in ('all', 'puzzels'):
        for lv in (1, 2, 3): play_puzzles(page, lv)
    if part in ('all', 'spel'):
        for btn, nm in [('raceEasy', 'pionnenrace'), ('raceHard', 'pionnenrace-moeilijk'), ('catchEasy', 'vangertje'), ('catchHard', 'vangertje-moeilijk'),
                        ('treasureEasy', 'schatkist'), ('treasureHard', 'schatkist-moeilijk')]:
            try: monkey(page, btn, nm)
            except Exception as e: issues.append(f'spel {nm}: script-fout {e}')
        ids = page.evaluate("(go(MiniGames), [...document.querySelectorAll('.screen button')].map(b=>b.id).filter(i=>i && !['back','soundBtn','raceEasy','raceHard','catchEasy','catchHard','treasureEasy','treasureHard'].includes(i)))")
        for btn in ids:
            try: monkey(page, btn, btn)
            except Exception as e: issues.append(f'spel {btn}: script-fout {e}')
    print('LOG:'); [print(' ', l) for l in log]
    print('ISSUES:'); [print(' -', i) for i in dict.fromkeys(issues)]
    ctx.close()
