"""Speeltest deel 1: alle schermen openen en ALLE lessen doorspelen zoals een kind.
Gebruik:  python tools/speeltest_lessen.py 1180x820
Geluid staat uit (Edge --mute-audio, Sound.say/play uit). Screenshots: %TEMP%/sammie-speeltest
Kijk na afloop zelf naar de screenshots: de test vindt wat stuk is, niet wat onhandig is.
"""
import sys, os, json, time, tempfile
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace(os.sep, '/')
OUT = os.path.join(tempfile.gettempdir(), 'sammie-speeltest')
os.makedirs(OUT, exist_ok=True)
W, H = (int(x) for x in (sys.argv[1] if len(sys.argv) > 1 else '1180x820').split('x'))
TAG = f'{W}x{H}'
issues = []

INIT = """
document.addEventListener('pointerdown',()=>{},true);
window.speechSynthesis && (window.speechSynthesis.speak = () => {});
window.addEventListener('load', () => {
  try { Sound.say = () => {}; Sound.play = () => {}; } catch (e) {}
  try {
    const r = BoardView.prototype.render;
    BoardView.prototype.render = function (b, o) { window.__hint = o && o.hint; window.__lastBoard = b; return r.apply(this, arguments); };
  } catch (e) {}
});
"""

def shot(page, name):
    page.screenshot(path=os.path.join(OUT, f'{TAG}-{name}.png'))

def vis(page, sel):
    loc = page.locator(sel)
    return loc.count() > 0 and loc.first.is_visible()

def overflow_check(page, where):
    r = page.evaluate("""() => {
      const bad = [];
      const vw = innerWidth, vh = innerHeight;
      document.querySelectorAll('button, .board, .bubble').forEach(el => {
        const b = el.getBoundingClientRect();
        if (b.width === 0 || getComputedStyle(el).visibility === 'hidden') return;
        if (el.closest('.confetti') ) return;
        const scrollable = el.closest('.scroll, .opp-grid, .lesson-map, .worlds, [style*=overflow]');
        if (b.right > vw + 1 || b.bottom > vh + 1 || b.left < -1)
          bad.push((el.id || el.className || el.tagName).toString().slice(0,40) + ' ' + Math.round(b.left)+','+Math.round(b.top)+' '+Math.round(b.width)+'x'+Math.round(b.height));
      });
      const doc = document.scrollingElement;
      return { bad: bad.slice(0, 6), pageScroll: doc.scrollHeight > vh + 2 || doc.scrollWidth > vw + 2 };
    }""")
    if r['bad'] or r['pageScroll']:
        issues.append(f'[{where}] buiten beeld: {r}')

def play_lesson(page, li):
    page.evaluate(f'go(LessonPlayer, {li})')
    page.wait_for_timeout(300)
    title = page.evaluate('LESSONS[%d].title' % li)
    stuck = 0
    for step in range(400):
        page.wait_for_timeout(120)
        if vis(page, '#modal'):
            txt = page.locator('#modal').inner_text()
            if 'promo' in (page.locator('#modal').get_attribute('class') or '') or vis(page, '.promo-btn'):
                page.locator('.promo-btn').first.click(force=True)
                continue
            if 'klaar' in txt.lower():
                return True, title
            issues.append(f'[les {li+1} {title}] onverwacht venster: {txt[:80]}')
            return False, title
        if vis(page, '#next'):
            page.locator('#next').click(force=True); stuck = 0; continue
        qb = page.locator('.quiz-btn:not(.wrong)')
        if qb.count() and qb.first.is_visible() and not vis(page, '.quiz-btn.right'):
            qb.first.click(force=True); page.wait_for_timeout(150); continue
        if vis(page, '#hintBtn'):
            page.evaluate('window.__hint = null')
            page.locator('#hintBtn').click(force=True); page.wait_for_timeout(80)
            page.locator('#hintBtn').click(force=True); page.wait_for_timeout(80)
            h = page.evaluate('window.__hint')
            if not h:
                stuck += 1
                if stuck > 15:
                    issues.append(f'[les {li+1} {title}] hint geeft niets, vast; tekst: ' + page.locator('.bubble').first.inner_text()[:100])
                    shot(page, f'vast-les{li+1}')
                    return False, title
                page.wait_for_timeout(500); continue
            page.locator(f'.board .sq[data-i="{h["from"]}"]').first.click(force=True)
            page.wait_for_timeout(60)
            page.locator(f'.board .sq[data-i="{h["to"]}"]').first.click(force=True)
            page.wait_for_timeout(900)
            stuck = 0
            continue
        if vis(page, '#replay') or vis(page, '#again'):
            stuck += 1
        else:
            stuck += 1
        if stuck > 40:
            issues.append(f'[les {li+1} {title}] vast: geen Verder/Hint')
            shot(page, f'vast-les{li+1}')
            return False, title
        page.wait_for_timeout(300)
    issues.append(f'[les {li+1} {title}] te veel stappen')
    return False, title

with sync_playwright() as p:
    ud = tempfile.mkdtemp()
    ctx = p.chromium.launch_persistent_context(ud, channel='msedge', headless=True, args=['--mute-audio', '--allow-file-access-from-files'], viewport={'width': W, 'height': H}, has_touch=True)
    ctx.add_init_script(INIT)
    page = ctx.new_page()
    page.on('pageerror', lambda e: issues.append(f'JS-FOUT: {e}'))
    page.on('console', lambda m: m.type == 'error' and issues.append(f'console: {m.text}'))
    page.goto(f'file:///{ROOT}/index.html')
    page.wait_for_timeout(800)
    shot(page, '01-home')
    overflow_check(page, 'home')

    # Alle schermen vanaf Home bekijken
    for sel, name in [('#toLessons', 'lessen'), ('#toPlay', 'spelen'), ('#toPuzzles', 'puzzels'), ('#toGames', 'spelletjes'),
                      ('#toPrizes', 'prijzen'), ('#toDiplomas', 'diplomas'), ('#toDaily', 'dagpuzzel'), ('#theme', 'kleuren'), ('#parent', 'instellingen'), ('#who', 'wie')]:
        page.evaluate('go(Home)'); page.wait_for_timeout(200)
        page.locator(sel).click(force=True); page.wait_for_timeout(500)
        shot(page, f'02-{name}')
        overflow_check(page, name)

    # Alle lessen spelen
    n = page.evaluate('LESSONS.length')
    res = []
    for li in range(n):
        ok, t = play_lesson(page, li)
        res.append((li + 1, t, ok))
        if li in (0, 10, n - 1):
            shot(page, f'03-les{li+1}-eind')
    page.evaluate('go(Home)'); page.wait_for_timeout(300)
    shot(page, '04-home-na-lessen')
    page.evaluate('go(Diplomas)'); page.wait_for_timeout(300)
    shot(page, '05-diplomas-na-lessen')
    print('LESSEN:', sum(1 for r in res if r[2]), 'van', n, 'gehaald')
    for r in res:
        if not r[2]: print('  NIET GEHAALD:', r)
    print('ISSUES:')
    for i in dict.fromkeys(issues): print(' -', i)
    ctx.close()
