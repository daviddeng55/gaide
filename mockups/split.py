"""Drafts: which cards stay next to the arrow (today's card) and which move into the G notch card.
python3 mockups/split.py writes h-both.html, h-typing.html, h-claude.html.
Each page shows the same three steps: type a command in the terminal, Claude's turn, and a click (always the notch)."""
from build import HERE, BASE_CSS, screen, CODE_FULL, TERM_BEFORE
from apple import APPLE_CSS, G_CSS, TL, CHEVRON, check, gwrap, G_ICON

# ---- today's card, drawn as the app draws it (index.css .cc): white, a progress bar, chips, code, Copy ----
OLD_CSS = """
.cc{position:absolute;z-index:8;width:372px;padding:0 20px 18px;border-radius:18px;background:rgba(255,255,255,.97);color:rgba(0,0,0,.86);
  font:14px/20px system-ui,-apple-system,sans-serif;letter-spacing:-.003em;-webkit-font-smoothing:antialiased;
  box-shadow:0 0 0 .5px rgba(0,0,0,.14),0 2px 6px -1px rgba(0,0,0,.1),0 18px 44px -14px rgba(0,0,0,.4)}
.cc-bar{display:flex;align-items:center;gap:10px;padding:18px 0 0;margin-bottom:14px;font-size:12.5px;color:rgba(0,0,0,.42)}
.cc-track{flex:1;height:6px;border-radius:99px;background:rgba(0,0,0,.06);overflow:hidden}
.cc-track i{display:block;height:100%;border-radius:99px;background:#007aff}
.cc-title{font-size:20px;font-weight:700;line-height:24px;letter-spacing:-.02em;margin-bottom:6px}
.cc-chips{display:flex;gap:4px;align-items:center;margin:8px 0 10px}
.cc-chip{display:inline-flex;align-items:center;min-height:26px;padding:3px 9px;border-radius:8px;background:rgba(0,0,0,.05);box-shadow:inset 0 0 0 .5px rgba(0,0,0,.13);font-size:13px}
.cc-chip.app{background:none;box-shadow:none;color:#007aff;padding-left:0}
.cc-code{padding:8px 10px;border-radius:8px;background:rgba(0,0,0,.045);box-shadow:inset 0 0 0 .5px rgba(0,0,0,.11);font:13px/16.5px ui-monospace,Menlo,monospace}
.cc-copy{margin-top:7px;padding:4px 9px;border-radius:8px;background:rgba(0,122,255,.13);color:#007aff;font-weight:600;font-size:13px}
.cc-say{color:rgba(0,0,0,.75)}
.cc-label{display:block;margin:10px 0 3px;font-weight:600;font-size:13px;color:rgba(0,0,0,.5)}
svg.lead{position:absolute;inset:0;width:1440px;height:900px;z-index:7;overflow:visible}
svg.lead line{stroke:#007aff;stroke-width:1;stroke-dasharray:3 2}
svg.lead circle{fill:none;stroke:#007aff;stroke-width:1.5}
"""

# ---- the notch card's parts for these steps ----
SPLIT_CSS = """
.arrow{position:absolute;z-index:9;filter:drop-shadow(0 1px 2px rgba(0,0,0,.3))}
.ring{position:absolute;z-index:8;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;
  box-shadow:0 0 0 2px #c686ff,0 0 16px 4px rgba(188,130,243,.6)}
.g-step{width:584px;border-radius:0 0 34px 34px;padding:44px 24px 20px}
.g-step h2{font-size:20px;font-weight:600;letter-spacing:-.02em;margin:12px 0 4px;line-height:1.2}
.g-step p{font-size:14px;line-height:1.4}
.g-code{margin-top:14px;display:flex;align-items:center;gap:10px;padding:10px 10px 10px 14px;border-radius:14px;background:rgba(120,120,128,.24)}
.g-code .mono{flex:1;font-size:14px}
.g-copy{flex:none;height:28px;padding:0 14px;border-radius:14px;background:rgba(255,255,255,.14);box-shadow:inset 0 1px 0 rgba(255,255,255,.18);font-size:13px;font-weight:600;display:grid;place-items:center}
.g-where{margin-top:12px;font-size:12.5px;display:flex;justify-content:space-between}
.g-cl{width:584px;border-radius:0 0 34px 34px;padding:44px 24px 20px}
.dots{display:inline-flex;gap:4px;margin-left:6px}.dots i{width:5px;height:5px;border-radius:50%;background:#d7b4ff;opacity:.5}.dots i:first-child{opacity:1}
.cl-live{background:rgba(10,132,255,.16);box-shadow:inset 0 0 0 1px rgba(10,132,255,.7);border-radius:3px}
.tag{position:absolute;z-index:9;top:0;right:-118px;font:600 12px/1 system-ui;padding:6px 10px;border-radius:12px}
.legend{display:flex;gap:28px;padding:0 32px 8px;font:13px/1.4 system-ui;color:#bdbdbd}
.legend b{color:#fff}
"""

ARROW = ('<svg class="arrow" style="left:{x}px;top:{y}px" width="22" height="22" viewBox="0 0 22 22">'
         '<path d="M2 2 L20 9.2 L12.2 11.9 L9.4 19.8 Z" fill="#2f6fed" stroke="white" stroke-width="1.6" stroke-linejoin="round"/></svg>')


def arrow(tip_x, tip_y, ring=False):
    a = ARROW.format(x=tip_x - 2, y=tip_y - 2)
    return a + (f'<div class="ring" style="left:{tip_x}px;top:{tip_y}px"></div>' if ring else "")


def compact(right):
    """The notch at rest while today's card is out: Gaide's icon, and the step number."""
    return gwrap(580, 16, "compact", f'{G_ICON}<span class="sec" style="font-size:12px;font-weight:600">{right}</span>', soft=True)


def old_card(x, y, title, body, n=4, lead=None, w=372):
    line = ""
    if lead:
        (x1, y1), (x2, y2) = lead
        line = f'<svg class="lead"><line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}"/><circle cx="{x2}" cy="{y2}" r="7"/></svg>'
    return line + f"""<div class="cc ap" style="left:{x}px;top:{y}px;width:{w}px;color:rgba(0,0,0,.86)">
  <div class="cc-bar"><span>Step {n} of 7</span><span class="cc-track"><i style="width:{n / 7 * 100:.0f}%"></i></span></div>
  <div class="cc-title">{title}</div>{body}</div>"""


# ---- step 1: type a command in VS Code's terminal ----
TERM_TYPE = TERM_BEFORE + "<cur></cur>"
TIP_TYPE = (176, 812)  # the end of the prompt, on the terminal's last line
OLD_TYPE = old_card(560, 560, "Run the cleaning script",
                    '<div class="cc-chips"><span class="cc-chip app">VS Code</span><span class="cc-chip">Terminal</span></div>'
                    '<div class="cc-code">python clean.py</div><div class="cc-copy">Copy</div>',
                    lead=((560, 700), (TIP_TYPE[0] + 8, TIP_TYPE[1] + 6))) + arrow(*TIP_TYPE)
NOTCH_TYPE = gwrap(428, 34, "g-step", f"""
  <div class="e-head">{G_ICON}<span class="gtxt">Clean the data</span><span class="ter">Step 4 of 7</span></div>
  <h2>Run the cleaning script</h2>
  <p class="sec">It drops the rows with no horsepower and saves clean_cars.csv.</p>
  <div class="g-code"><span class="mono">python clean.py</span><span class="g-copy">Copy</span></div>
  <div class="g-where"><span class="sec">Paste it in VS Code's terminal, where the arrow is</span><span class="ter">⌘V</span></div>""") + arrow(*TIP_TYPE, ring=True)

# ---- step 2: Claude's turn, Claude Code in the terminal writing clean.py ----
TERM_CLAUDE = """<b>~/car-mpg</b> $ claude
<span style="color:#9a9a9a">&gt; Drop the rows with no horsepower, and the name column. Print how many cars are left.</span>
<span style="color:#d97757">⏺</span> Update(clean.py)
  ⎿  <span class="cl-live">Added 3 lines: dropna(subset=["horsepower"]), drop(columns=["name"]), print</span>

<span style="color:#d97757">✻</span> Writing… <span style="color:#7a7a7a">(esc to interrupt)</span>"""
CLAUDE_LINE_Y = 664  # the line Claude is writing, in the terminal
OLD_CLAUDE = old_card(110, CLAUDE_LINE_Y + 22, "Claude's turn",
                      '<p class="cc-say">Claude is changing clean.py. Watch lines 7–9 come in.</p>'
                      '<span class="cc-label">Look for</span><p class="cc-say"><span class="mono">dropna</span> removes a row when its horsepower is empty.</p>', n=3, w=440)
NOTCH_CLAUDE = gwrap(428, 34, "g-cl", f"""
  <div class="e-head">{G_ICON}<span class="gtxt">Claude's turn</span><span class="dots"><i></i><i></i><i></i></span><span class="ter">Step 3 of 7</span></div>
  <h2>Claude is changing clean.py</h2>
  <p class="sec">Watch lines 7–9 come in. Look for <span class="mono">dropna</span>: it removes a row when its horsepower is empty.</p>
  <div class="g-where"><span class="sec">Lines 7–9 glow in the editor</span><span class="ter">You'll answer a question after</span></div>""")
CODE_CLAUDE = CODE_FULL[:9]

# ---- step 3: a click, not in a terminal (always the notch) ----
TIP_CLICK = (236, 84)  # the train.py tab
NOTCH_CLICK = gwrap(428, 34, "g-step", f"""
  <div class="e-head">{G_ICON}<span class="gtxt">Train the model</span><span class="ter">Step 5 of 7</span></div>
  <h2>Open train.py</h2>
  <p class="sec">Click its tab, where the arrow points. This file trains the model on clean_cars.csv.</p>""") + arrow(*TIP_CLICK, ring=True)

SCENES = {
    "type_old": ("Type a command", "today's card stays next to the arrow, at the terminal; the notch shows only the step number",
                 screen(CODE_FULL, TERM_TYPE, TL + compact("4/7") + OLD_TYPE)),
    "type_notch": ("Type a command", "the step and its Copy button are in the notch; the arrow and a glow ring mark the terminal line",
                   screen(CODE_FULL, TERM_TYPE, TL + NOTCH_TYPE)),
    "claude_old": ("Claude's turn", "today's card sits right under Claude's line in the terminal",
                   screen(CODE_CLAUDE, TERM_CLAUDE, TL + compact("3/7") + OLD_CLAUDE, marked=(7, 8, 9))),
    "claude_notch": ("Claude's turn", "the notch says what Claude is doing; Claude's lines glow in the editor",
                     screen(CODE_CLAUDE, TERM_CLAUDE, TL + NOTCH_CLAUDE, marked=(7, 8, 9))),
    "click": ("A click outside the terminal", "always the notch card (the same in every draft)",
              screen(CODE_FULL, "<b>~/car-mpg</b> $ ", TL + NOTCH_CLICK)),
}

PAGES = {
    "h-both": ("H1 · Both terminal cards stay", "typing a command and Claude's turn keep today's card; everything else uses the notch",
               ["type_old", "claude_old", "click"]),
    "h-typing": ("H2 · Only typing stays", "typing a command keeps today's card; Claude's turn moves to the notch",
                 ["type_old", "claude_notch", "click"]),
    "h-claude": ("H3 · Only Claude's turn stays", "Claude's turn keeps today's card; typing a command moves to the notch",
                 ["type_notch", "claude_old", "click"]),
}


def page(title, note, keys):
    body = "".join(f'<div class="cap"><b>{i}. {SCENES[k][0]}</b>{SCENES[k][1]}</div>{SCENES[k][2]}' for i, k in enumerate(keys, 1))
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Notch split: {title}</title>
<style>{BASE_CSS}{APPLE_CSS}{G_CSS}{OLD_CSS}{SPLIT_CSS}</style></head>
<body><div class="sheet-head">{title}<small>{note}</small></div>{body}<div style="height:24px"></div></body></html>"""


if __name__ == "__main__":
    for slug, (title, note, keys) in PAGES.items():
        (HERE / f"{slug}.html").write_text(page(title, note, keys))
        print("wrote", slug)
