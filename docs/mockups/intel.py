"""Draft I: the terminal card only when Gaide explains code; the G notch for everything else; a glowing
Apple-Intelligence arrow; in a browser a small notch and the arrow guides alone.
python3 docs/mockups/intel.py writes i-split.html."""
from build import HERE, BASE_CSS, screen, CODE_FULL
from apple import APPLE_CSS, G_CSS, TL, gwrap, G_ICON, G_STATES
from split import OLD_CSS, SPLIT_CSS, old_card, TERM_TYPE, TIP_TYPE, NOTCH_TYPE

INTEL_CSS = """
.aiarrow{position:absolute;z-index:9;filter:drop-shadow(0 0 5px rgba(198,134,255,.95)) drop-shadow(0 0 14px rgba(255,103,120,.45)) drop-shadow(0 1px 2px rgba(0,0,0,.4))}
.aichip{position:absolute;z-index:9;padding:7px 13px;border-radius:15px;background:rgba(22,22,26,.86);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);
  color:#fff;font:600 13px/1 system-ui,-apple-system,sans-serif;letter-spacing:-.01em;white-space:nowrap;
  box-shadow:0 0 0 1px rgba(198,134,255,.65),0 0 18px rgba(188,130,243,.5),0 8px 24px rgba(0,0,0,.35)}
.mini{left:610px;width:220px;height:32px;border-radius:0 0 14px 14px;display:flex;align-items:center;justify-content:space-between;padding:0 10px}
.cc-ln{margin-top:8px}
.cc-ln code{display:block;padding:5px 8px;border-radius:4px;background:#161b22;box-shadow:inset 0 0 0 1px #21262d;color:#f0f6fc;font:inherit}
.cc-ln code b{color:#6e7681;font-weight:400;margin-right:8px}
.cc-ln p{margin:3px 0 0 8px;color:#8b949e}
/* the browser */
.br{position:relative;width:1440px;height:900px;overflow:hidden;background:#1e1e1e;font-family:system-ui,-apple-system,sans-serif}
.br .menubar span:first-child{font-weight:700}
.br-bar{position:absolute;top:32px;left:0;right:0;height:52px;background:#2a2a2d;border-bottom:1px solid #3a3a3d;display:flex;align-items:center}
.br-bar .tl{position:static;margin-left:16px}
.br-url{margin:0 auto;width:520px;height:32px;border-radius:9px;background:#3a3a3e;color:#d8d8d8;font-size:13px;display:grid;place-items:center}
.br-page{position:absolute;top:85px;left:0;right:0;bottom:0;background:#fff;color:#1d1d1f;padding:48px 140px}
.br-page h1{font-size:34px;font-weight:700;letter-spacing:-.02em}
.br-page .meta{margin-top:8px;color:#6e6e73;font-size:15px}
.br-dl{position:absolute;left:1040px;top:150px;height:40px;padding:0 22px;border-radius:10px;background:#0071e3;color:#fff;font-weight:600;font-size:15px;display:grid;place-items:center}
.br-tab{margin-top:40px;border-collapse:collapse;font-size:14px;width:760px}
.br-tab td,.br-tab th{border-bottom:1px solid #e5e5ea;padding:10px 8px;text-align:left}
.br-tab th{color:#6e6e73;font-weight:500}
"""


def ai_arrow(x, y, label=None, ring=True):
    """The glowing arrow: the app's arrow shape, filled with the Apple Intelligence colours, white edge, soft glow."""
    a = (f'<svg class="aiarrow" style="left:{x - 3}px;top:{y - 3}px" width="28" height="28" viewBox="0 0 22 22">'
         '<defs><linearGradient id="ig" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8d9fff"/>'
         '<stop offset=".4" stop-color="#bc82f3"/><stop offset=".75" stop-color="#ff6778"/><stop offset="1" stop-color="#ffba71"/></linearGradient></defs>'
         '<path d="M2 2 L20 9.2 L12.2 11.9 L9.4 19.8 Z" fill="url(#ig)" stroke="white" stroke-width="1.4" stroke-linejoin="round"/></svg>')
    r = f'<div class="ring" style="left:{x}px;top:{y}px"></div>' if ring else ""
    c = f'<div class="aichip" style="left:{x + 26}px;top:{y + 18}px">{label}</div>' if label else ""
    return r + a + c


def notch_rest(right, mini=False):
    cls = "mini" if mini else "compact"
    return gwrap(610 if mini else 580, 14 if mini else 16, cls,
                 f'{G_ICON}<span class="sec" style="font-size:12px;font-weight:600">{right}</span>', soft=True)


# 1. Explaining code: the terminal card, beside Claude's new lines (or the lines you paste, By hand).
LINES = [
    ("7", 'df.dropna(subset=["horsepower"])', "Drops the 6 cars with no horsepower: a model can't learn from a blank."),
    ("8", 'df.drop(columns=["name"])', "A car's name doesn't help predict its mpg."),
    ("9", 'print(f"Cars left: {len(df)}")', "A check: you should see 392."),
]
EXPLAIN = old_card(560, 236, "What Claude wrote", "".join(
    f'<div class="cc-ln"><code><b>{n}</b>{c}</code><p>{t}</p></div>' for n, c, t in LINES), n=3, w=470,
    lead=((560, 282), (392, 278)))
S_EXPLAIN = screen(CODE_FULL[:9], "<b>~/car-mpg</b> $ ", TL + notch_rest("3/7") + EXPLAIN, marked=(7, 8, 9))

# 2. Not explaining code (a command to type): the notch, and the glowing arrow at the terminal line.
NOTCH_ONLY = NOTCH_TYPE.split('<svg class="arrow"')[0]
S_COMMAND = screen(CODE_FULL, TERM_TYPE, TL + NOTCH_ONLY + ai_arrow(*TIP_TYPE))

# 3. A guess question: the notch asks (G).
S_ASK = G_STATES[1]

# 4. In a browser: a small notch (step number only) and the arrow guides, with one short label.
S_BROWSER = f"""<div class="br">
  <div class="menubar"><span>Safari</span><span>File</span><span>Edit</span><span>View</span><span>History</span><span>Bookmarks</span><span>Window</span><span>Help</span>
    <span class="mb-right">Wed 9 Dec&nbsp;&nbsp;14:32</span></div>
  <div class="notch"></div>
  <div class="br-bar"><div class="tl"><i></i><i></i><i></i></div><div class="br-url">archive.example.edu/dataset/auto-mpg</div></div>
  <div class="br-page"><h1>Auto MPG</h1><div class="meta">398 cars · 9 columns · fuel use in miles per gallon</div>
    <table class="br-tab"><tr><th>Column</th><th>Type</th><th>Missing</th></tr>
    <tr><td>mpg</td><td>number</td><td>no</td></tr><tr><td>cylinders</td><td>whole number</td><td>no</td></tr>
    <tr><td>horsepower</td><td>number</td><td>yes</td></tr><tr><td>weight</td><td>number</td><td>no</td></tr>
    <tr><td>name</td><td>text</td><td>no</td></tr></table></div>
  <div class="br-dl">Download</div>
  {notch_rest("1/7", mini=True)}{ai_arrow(1138, 180, "Click Download", ring=False)}
</div>"""

SCENES = [
    ("Explaining code", "the terminal card, beside the lines it explains (Claude's new lines here; the lines you paste in By hand)", S_EXPLAIN),
    ("A command to type", "not explaining code, so the notch holds the step and Copy; the glowing arrow marks the terminal line", S_COMMAND),
    ("A guess", "the notch asks; the screen edge glows once", S_ASK),
    ("In a browser", "a small notch with only the step number; the glowing arrow guides, with one short label", S_BROWSER),
]

if __name__ == "__main__":
    body = "".join(f'<div class="cap"><b>{i}. {n}</b>{d}</div>{s}' for i, (n, d, s) in enumerate(SCENES, 1))
    html = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Notch split: I</title>
<style>{BASE_CSS}{APPLE_CSS}{G_CSS}{OLD_CSS}{SPLIT_CSS}{INTEL_CSS}</style></head>
<body><div class="sheet-head">I · Terminal card for code, notch for the rest<small>with the glowing arrow; in a browser the arrow guides alone</small></div>{body}<div style="height:24px"></div></body></html>"""
    (HERE / "i-split.html").write_text(html)
    print("wrote i-split")
