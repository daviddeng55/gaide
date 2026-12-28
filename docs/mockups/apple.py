"""Builds the Apple-style notch-teacher mockups: python3 docs/mockups/apple.py
E · Notch: black, grows out of the notch like the Dynamic Island.
F · Liquid Glass: the notch shows a small sign; the card is macOS 26 glass under it.
Same fake VS Code screen and words as build.py; only the look changes."""
from build import (HERE, BASE_CSS, screen, CODE_FULL, CODE_BEFORE,
                   TERM_BEFORE, TERM_AFTER, Q, CHOICES)

# Apple dark-mode system colours and the system font (SF Pro / SF Mono).
APPLE_CSS = """
.screen{font-family:system-ui,-apple-system,sans-serif}
.menubar{background:linear-gradient(90deg,#14233f 0%,#2b2a55 45%,#3b2f57 60%,#173548 100%);color:#fff;font-size:13px;gap:20px}
.menubar span{text-shadow:0 1px 2px rgba(0,0,0,.25)}
.vs-title{border-radius:10px 10px 0 0}
.tl{position:absolute;top:44px;left:16px;display:flex;gap:8px;z-index:3}
.tl i{width:12px;height:12px;border-radius:50%;background:#ff5f57}
.tl i:nth-child(2){background:#febc2e}.tl i:nth-child(3){background:#28c840}
.ap{font-family:system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased;color:#fff;z-index:12;letter-spacing:-.01em}
.sec{color:rgba(235,235,245,.6)}
.ter{color:rgba(235,235,245,.38)}
.mono{font-family:ui-monospace,"SF Mono",Menlo,monospace;letter-spacing:0}
.appicon{width:18px;height:18px;flex:none}
.sym{flex:none}
.ln.mark{background:rgba(10,132,255,.13);box-shadow:inset 3px 0 0 #0a84ff}
.ln.mark i{color:#fff}
/* the notch shape: black, with curved shoulders where it meets the top edge */
.isl{position:absolute;top:0;background:#000}
.isl:before,.isl:after{content:"";position:absolute;top:0;width:12px;height:12px}
.isl:before{left:-12px;background:radial-gradient(circle at 0 100%,transparent 11.5px,#000 12px)}
.isl:after{right:-12px;background:radial-gradient(circle at 100% 100%,transparent 11.5px,#000 12px)}
.compact{left:580px;width:280px;height:32px;border-radius:0 0 16px 16px;display:flex;align-items:center;justify-content:space-between;padding:0 12px}
.cols{display:flex;gap:3px;width:150px}
.cols i{flex:1;height:14px;border-radius:3px;background:rgba(235,235,245,.3)}
.cols i.x{background:transparent;box-shadow:inset 0 0 0 1.5px #ff453a}
"""

ICON = ('<svg class="appicon" viewBox="0 0 64 64"><defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0" stop-color="#7a95ff"/><stop offset="1" stop-color="#3b4fd6"/></linearGradient></defs>'
        '<rect width="64" height="64" rx="15" fill="url(#ag)"/>'
        '<circle cx="32" cy="32" r="17" fill="none" stroke="#fff" stroke-width="4.5"/>'
        '<path d="M32 18 L37.5 32 L32 46 L26.5 32Z" fill="#fff"/></svg>')


def icon(px):
    return ICON.replace('class="appicon"', f'class="appicon" style="width:{px}px;height:{px}px"')


def check(px, color="#30d158"):
    return (f'<svg class="sym" width="{px}" height="{px}" viewBox="0 0 20 20"><circle cx="10" cy="10" r="10" fill="{color}"/>'
            '<path d="M5.6 10.4l2.9 2.9 5.9-6.2" fill="none" stroke="#000" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>')


def question(px):
    return (f'<svg class="sym" width="{px}" height="{px}" viewBox="0 0 20 20"><circle cx="10" cy="10" r="10" fill="#ff9f0a"/>'
            '<text x="10" y="14.6" text-anchor="middle" font-family="system-ui" font-weight="700" font-size="13" fill="#000">?</text></svg>')


CHEVRON = ('<svg class="sym" width="7" height="11" viewBox="0 0 7 11"><path d="M1.2 1l4.5 4.5L1.2 10" fill="none" '
           'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>')
TL = '<div class="tl"><i></i><i></i><i></i></div>'
COLS = '<div class="cols">' + '<i></i>' * 8 + '<i class="x"></i></div>'
COMPACT = f'<div class="ov ap isl compact">{icon(18)}{question(18)}</div>'
DONE_LINE = 'Claude dropped <span class="mono">name</span> and 6 cars with no horsepower.'
CAPS = [
    ("Idle", "the notch grows a little: Gaide on the left, an orange question mark on the right when a question waits"),
    ("Asks", "at an ML decision the card opens; one question, four choices, and “Why it matters” for the long text"),
    ("Shows", "Claude wrote lines 7–8; the VS Code extension tints them; “Show” jumps there. No lines drawn across the screen"),
]


def page(title, note, css, states, caps=None):
    body = "".join(f'<div class="cap"><b>{i}. {n}</b>{d}</div>{s}'
                   for i, ((n, d), s) in enumerate(zip(caps or CAPS, states), 1))
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Notch teacher: {title}</title>
<style>{BASE_CSS}{APPLE_CSS}{css}</style></head>
<body><div class="sheet-head">{title}<small>{note}</small></div>{body}<div style="height:24px"></div></body></html>"""


# -------------------------------------------------------------------- E Notch
E_CSS = """
.e-ask{left:428px;width:584px;border-radius:0 0 38px 38px;padding:44px 26px 22px;box-shadow:0 18px 50px rgba(0,0,0,.5)}
.e-head{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600}
.e-head .ter{margin-left:auto;font-weight:500}
.e-ask h2{font-size:22px;font-weight:600;letter-spacing:-.022em;margin:14px 0 4px;line-height:1.2}
.e-ask p{font-size:14px;line-height:1.4}
.e-opts{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:18px}
.e-opt{height:40px;border-radius:20px;background:rgba(120,120,128,.32);display:grid;place-items:center;font-size:14px;font-weight:500}
.e-why{margin-top:16px;display:flex;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:500;color:#0a84ff}
.e-done{left:490px;width:460px;border-radius:0 0 32px 32px;padding:44px 22px 18px;box-shadow:0 18px 50px rgba(0,0,0,.5)}
.e-row{display:flex;gap:12px;align-items:flex-start}
.e-row .txt{flex:1;font-size:15px;font-weight:500;line-height:1.35}
.e-row .txt .mono{font-size:14px}
.btn{flex:none;height:28px;padding:0 14px;border-radius:14px;background:#0a84ff;color:#fff;font-size:13px;font-weight:600;display:grid;place-items:center}
.e-viz{display:flex;align-items:center;gap:12px;margin:12px 0 0 34px;font-size:12px}
"""
E_STATES = [
    screen(CODE_FULL[:6], TERM_BEFORE, TL + COMPACT),
    screen(CODE_BEFORE, TERM_BEFORE, TL + f"""<div class="ov ap isl e-ask">
  <div class="e-head">{icon(18)}<span class="sec">Clean the data</span><span class="ter">Step 3 of 7</span></div>
  <h2>{Q}</h2>
  <p class="sec">Claude loaded raw_cars.csv: 398 cars, 9 columns. The model will predict mpg from the rest.</p>
  <div class="e-opts">{''.join(f'<div class="e-opt mono">{c}</div>' for c in CHOICES)}</div>
  <div class="e-why">Why it matters {CHEVRON}</div></div>"""),
    screen(CODE_FULL, TERM_AFTER, TL + f"""<div class="ov ap isl e-done">
  <div class="e-row">{check(22)}<div class="txt">{DONE_LINE}</div><div class="btn">Show</div></div>
  <div class="e-viz">{COLS}<span class="sec">9 → 8 columns · 392 of 398 cars</span></div></div>""", marked=(7, 8)),
]

# ------------------------------------------------------------- F Liquid Glass
F_CSS = """
.glass{position:absolute;border-radius:26px;background:rgba(44,44,48,.55);backdrop-filter:blur(28px) saturate(180%);-webkit-backdrop-filter:blur(28px) saturate(180%);
  box-shadow:0 24px 60px rgba(0,0,0,.5),0 0 0 .5px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.18)}
.glass:before{content:"";position:absolute;inset:0;border-radius:inherit;padding:1px;pointer-events:none;
  background:linear-gradient(140deg,rgba(255,255,255,.5),rgba(255,255,255,.08) 30%,rgba(255,255,255,.03) 65%,rgba(255,255,255,.28));
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
.f-ask{left:480px;top:44px;width:480px;padding:18px 20px 16px}
.f-head{display:flex;align-items:center;gap:10px}
.f-head b{font-size:13px;font-weight:600}
.f-head .ter{margin-left:auto;font-size:12px;font-weight:500}
.f-ask h2{font-size:19px;font-weight:600;letter-spacing:-.02em;margin:14px 0 3px;line-height:1.2}
.f-ask p{font-size:13px;line-height:1.4}
.f-opts{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:16px}
.f-opt{position:relative;height:34px;border-radius:17px;background:rgba(255,255,255,.1);box-shadow:inset 0 1px 0 rgba(255,255,255,.14),inset 0 0 0 .5px rgba(255,255,255,.12);display:grid;place-items:center;font-size:13px;font-weight:500}
.f-foot{margin-top:14px;padding-top:12px;border-top:.5px solid rgba(255,255,255,.12);display:flex;align-items:center;justify-content:space-between;font-size:12.5px}
.f-foot .why{display:flex;align-items:center;gap:6px;color:#4ca2ff;font-weight:500}
.f-done{left:500px;top:44px;width:440px;padding:14px 16px 14px 14px;border-radius:22px}
.f-row{display:flex;gap:12px;align-items:flex-start}
.f-row .txt{flex:1;font-size:13px;line-height:1.38}
.f-row .txt b{font-weight:600;display:flex;justify-content:space-between}
.f-row .txt b .ter{font-weight:400}
.f-row .txt .mono{font-size:12.5px}
.gbtn{flex:none;align-self:center;height:28px;padding:0 14px;border-radius:14px;background:rgba(255,255,255,.14);box-shadow:inset 0 1px 0 rgba(255,255,255,.18);font-size:13px;font-weight:600;display:grid;place-items:center}
.f-viz{display:flex;align-items:center;gap:12px;margin:10px 0 0 50px;font-size:11.5px}
"""
F_STATES = [
    screen(CODE_FULL[:6], TERM_BEFORE, TL + COMPACT),
    screen(CODE_BEFORE, TERM_BEFORE, TL + COMPACT + f"""<div class="ov ap glass f-ask">
  <div class="f-head">{icon(30)}<b>Gaide</b><span class="sec" style="font-size:13px">Clean the data</span><span class="ter">Step 3 of 7</span></div>
  <h2>{Q}</h2>
  <p class="sec">Claude loaded raw_cars.csv: 398 cars, 9 columns. The model will predict mpg from the rest.</p>
  <div class="f-opts">{''.join(f'<div class="f-opt mono">{c}</div>' for c in CHOICES)}</div>
  <div class="f-foot"><span class="why">Why it matters {CHEVRON}</span><span class="ter">Answer to go on</span></div></div>"""),
    screen(CODE_FULL, TERM_AFTER, TL + f'<div class="ov ap isl compact">{icon(18)}{check(18)}</div>' + f"""<div class="ov ap glass f-done">
  <div class="f-row">{icon(38)}<div class="txt"><b>Gaide <span class="ter">now</span></b>{DONE_LINE}</div><div class="gbtn">Show</div></div>
  <div class="f-viz">{COLS}<span class="sec">9 → 8 columns · 392 of 398 cars</span></div></div>""", marked=(7, 8)),
]

# ------------------------------------------------------ G Intelligence glow
# The Siri / Apple Intelligence look: a moving rainbow glow (pink, orange, purple, blue).
GLOW = "#bc82f3,#f5b9ea,#8d9fff,#aa6eee,#ff6778,#ffba71,#c686ff,#bc82f3"
G_CSS = """
@property --a{syntax:'<angle>';inherits:false;initial-value:0deg}
@keyframes gSpin{to{--a:360deg}}
.gw{position:absolute;top:0;z-index:12}
.gw .isl{position:relative;left:0;border-radius:0 0 var(--r) var(--r)}
.gw .glow,.gw .rim{position:absolute;background:conic-gradient(from var(--a),GLOW);animation:gSpin 5s linear infinite;z-index:-1}
.gw .rim{inset:0 -1.5px -1.5px -1.5px;border-radius:0 0 calc(var(--r) + 1.5px) calc(var(--r) + 1.5px)}
.gw .glow{inset:0 -6px -10px -6px;border-radius:0 0 calc(var(--r) + 8px) calc(var(--r) + 8px);filter:blur(22px)}
.gw.soft .glow{inset:0 -2px -4px -2px;filter:blur(12px);opacity:.8}
.edge{position:absolute;inset:0;z-index:5;pointer-events:none;filter:blur(16px);opacity:.95}
.edge i{position:absolute;inset:-6px;padding:18px;background:conic-gradient(from var(--a),GLOW);animation:gSpin 6s linear infinite;
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
.spark{width:12px;height:12px;border-radius:50%;background:conic-gradient(from var(--a),GLOW);animation:gSpin 3s linear infinite;box-shadow:0 0 10px 2px rgba(188,130,243,.7)}
.gtxt{background:linear-gradient(90deg,#c686ff,#f5b9ea 45%,#ffba71);-webkit-background-clip:text;background-clip:text;color:transparent}
.ln.mark{background:linear-gradient(90deg,rgba(188,130,243,.24),rgba(141,159,255,.16) 35%,rgba(255,103,120,.08) 70%,transparent);box-shadow:inset 3px 0 0 #c686ff}
.g-ask{width:584px;border-radius:0 0 38px 38px;padding:44px 26px 22px}
.g-done{width:460px;border-radius:0 0 32px 32px;padding:44px 22px 18px}
.g-why{margin-top:16px;display:flex;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:500;color:#d7b4ff}
.g-show{flex:none;height:28px;padding:0 14px;border-radius:14px;background:rgba(255,255,255,.14);box-shadow:inset 0 1px 0 rgba(255,255,255,.18);font-size:13px;font-weight:600;display:grid;place-items:center}
""".replace("GLOW", GLOW) + E_CSS

G_ICON = (icon(18).replace('id="ag"', 'id="ag2"').replace("url(#ag)", "url(#ag2)")
          .replace('<stop offset="0" stop-color="#7a95ff"/><stop offset="1" stop-color="#3b4fd6"/>',
                   '<stop offset="0" stop-color="#8d9fff"/><stop offset=".55" stop-color="#bc82f3"/><stop offset="1" stop-color="#ff6778"/>'))


def gwrap(left, radius, inner_cls, inner, soft=False):
    return (f'<div class="ov ap gw{" soft" if soft else ""}" style="left:{left}px;--r:{radius}px"><div class="glow"></div><div class="rim"></div>'
            f'<div class="isl {inner_cls}">{inner}</div></div>')


G_COMPACT = gwrap(580, 16, "compact", f'{G_ICON}<span class="spark"></span>', soft=True)
G_CAPS = [
    ("Idle", "a soft rainbow glow under the notch, and a glowing dot on the right, when a question waits"),
    ("Asks", "the screen edge glows once, like Siri; the card grows out of the notch with a glowing rim"),
    ("Shows", "Claude's new lines 7–8 get the same glow colours; “Show” jumps there"),
]
G_STATES = [
    screen(CODE_FULL[:6], TERM_BEFORE, TL + G_COMPACT),
    screen(CODE_BEFORE, TERM_BEFORE, TL + '<div class="edge"><i></i></div>' + gwrap(428, 38, "g-ask", f"""
  <div class="e-head">{G_ICON}<span class="gtxt">Clean the data</span><span class="ter">Step 3 of 7</span></div>
  <h2 style="font-size:22px;font-weight:600;letter-spacing:-.022em;margin:14px 0 4px;line-height:1.2">{Q}</h2>
  <p class="sec" style="font-size:14px;line-height:1.4">Claude loaded raw_cars.csv: 398 cars, 9 columns. The model will predict mpg from the rest.</p>
  <div class="e-opts">{''.join(f'<div class="e-opt mono">{c}</div>' for c in CHOICES)}</div>
  <div class="g-why">Why it matters {CHEVRON}</div>""")),
    screen(CODE_FULL, TERM_AFTER, TL + gwrap(490, 32, "g-done", f"""
  <div class="e-row">{check(22)}<div class="txt">{DONE_LINE}</div><div class="g-show">Show</div></div>
  <div class="e-viz">{COLS}<span class="sec">9 → 8 columns · 392 of 398 cars</span></div>""", soft=True), marked=(7, 8)),
]

PAGES = {
    "e-notch": ("E · Notch", "Apple's Dynamic Island, on the Mac: pure black, grows out of the notch with curved shoulders, shrinks back", E_CSS, E_STATES),
    "f-glass": ("F · Liquid Glass", "macOS 26: the notch only shows a sign; the card is a glass panel under it, like a notification", F_CSS, F_STATES),
    "g-glow": ("G · Intelligence", "the Siri glow: a moving rainbow rim around the notch card, the screen edge glows when Gaide asks", G_CSS, G_STATES, G_CAPS),
}

if __name__ == "__main__":
    for slug, (title, note, css, states, *caps) in PAGES.items():
        (HERE / f"{slug}.html").write_text(page(title, note, css, states, *caps))
        print("wrote", slug)
