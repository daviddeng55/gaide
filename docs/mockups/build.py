"""Builds the four notch-teacher mockups: python3 docs/mockups/build.py
Each page shows one style in three states over the same fake VS Code screen."""
from pathlib import Path

HERE = Path(__file__).parent

# ---- the fake screen (1440 x 900, MacBook notch at top centre) -------------
CODE_FULL = [
    '<ck>import</ck> <cv>pandas</cv> <ck>as</ck> <cv>pd</cv>',
    '',
    '<cv>df</cv> = <cv>pd</cv>.<cf>read_csv</cf>(<cs>"raw_cars.csv"</cs>)',
    '<cf>print</cf>(<cv>df</cv>.<cf>head</cf>())',
    '<cf>print</cf>(<cv>df</cv>.<cf>isna</cf>().<cf>sum</cf>())',
    '',
    '<cv>df</cv> = <cv>df</cv>.<cf>dropna</cf>(<cp>subset</cp>=[<cs>"horsepower"</cs>])',
    '<cv>df</cv> = <cv>df</cv>.<cf>drop</cf>(<cp>columns</cp>=[<cs>"name"</cs>])',
    '<cf>print</cf>(<cs>f"Cars left: </cs>{<cf>len</cf>(<cv>df</cv>)}<cs>"</cs>)',
    '<cv>df</cv>.<cf>to_csv</cf>(<cs>"clean_cars.csv"</cs>, <cp>index</cp>=<ck>False</ck>)',
]
CODE_BEFORE = CODE_FULL[:6] + ['<cur></cur>']

TERM_BEFORE = """<b>~/car-mpg</b> $ python clean.py
    mpg  cylinders  horsepower  weight  ...  model_year  origin                       name
0  18.0          8       130.0    3504  ...          70       1  chevrolet chevelle malibu
1  15.0          8       165.0    3693  ...          70       1          buick skylark 320
2  18.0          8       150.0    3436  ...          70       1         plymouth satellite
3  16.0          8       150.0    3433  ...          70       1              amc rebel sst
4  17.0          8       140.0    3449  ...          70       1                ford torino

[5 rows x 9 columns]
mpg             0
horsepower      6
name            0
<b>~/car-mpg</b> $ """

TERM_AFTER = "\n".join(TERM_BEFORE.split("\n")[7:-1]) + """
<b>~/car-mpg</b> $ python clean.py
Cars left: 392
<b>~/car-mpg</b> $ """


def screen(code, term, overlay, marked=()):
    lines = []
    for i, src in enumerate(code, 1):
        cls = ' class="ln mark"' if i in marked else ' class="ln"'
        lines.append(f'<div{cls}><i>{i}</i><span>{src}</span></div>')
    return f"""
<div class="screen">
  <div class="menubar"><span class="mb-app">Code</span><span>File</span><span>Edit</span><span>Selection</span><span>View</span><span>Go</span><span>Run</span><span>Terminal</span><span>Window</span><span>Help</span>
    <span class="mb-right">Wed 9 Dec&nbsp;&nbsp;14:32</span></div>
  <div class="notch"></div>
  <div class="vs-title">clean.py — car-mpg</div>
  <div class="vs-activity"><svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z M14 3v4h4" /></svg><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></svg><svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="8" r="2.2"/><path d="M6 8.2v7.6M18 10.2c0 4-6 3-11 6"/></svg></div>
  <div class="vs-tabs"><div class="tab on">clean.py</div><div class="tab">train.py</div><div class="tab">raw_cars.csv</div></div>
  <div class="vs-crumbs">car-mpg › clean.py</div>
  <div class="vs-code">{''.join(lines)}</div>
  <div class="vs-panel"><div class="vs-panel-tabs"><span>Problems</span><span>Output</span><span class="on">Terminal</span></div><pre>{term}</pre></div>
  <div class="vs-status"><span>main</span><span>Python 3.12 (.venv)</span><span class="st-right">Ln 7, Col 1&nbsp;&nbsp;&nbsp;Spaces: 4&nbsp;&nbsp;&nbsp;UTF-8</span></div>
  {overlay}
</div>"""


BASE_CSS = """
*{box-sizing:border-box;margin:0;padding:0}
body{background:#0c0c0c;width:1440px;font:14px/1.4 -apple-system,BlinkMacSystemFont,sans-serif;color:#ccc}
.sheet-head{height:56px;display:flex;align-items:center;gap:16px;padding:0 32px;color:#e8e8e8;font:600 18px/1 -apple-system,sans-serif}
.sheet-head small{font-weight:400;color:#9a9a9a;font-size:14px}
.cap{height:44px;display:flex;align-items:flex-end;padding:0 32px 10px;color:#bdbdbd;font:500 14px/1 -apple-system,sans-serif}
.cap b{color:#fff;margin-right:8px}
.screen{position:relative;width:1440px;height:900px;overflow:hidden;background:#1f1f1f;font-family:-apple-system,sans-serif}
.menubar{position:absolute;inset:0 0 auto 0;height:32px;background:#151515;display:flex;align-items:center;gap:18px;padding:0 20px;font-size:13px;color:#e6e6e6}
.mb-app{font-weight:700}.mb-right{margin-left:auto}
.notch{position:absolute;left:627px;top:0;width:186px;height:32px;background:#000;border-radius:0 0 12px 12px;z-index:10}
.vs-title{position:absolute;top:32px;left:0;right:0;height:35px;background:#181818;border-bottom:1px solid #2b2b2b;text-align:center;line-height:35px;font-size:12.5px;color:#9d9d9d}
.vs-activity{position:absolute;top:67px;left:0;bottom:22px;width:48px;background:#181818;border-right:1px solid #2b2b2b;display:flex;flex-direction:column;align-items:center;gap:22px;padding-top:14px}
.vs-activity svg{width:22px;height:22px;fill:none;stroke:#858585;stroke-width:1.6}
.vs-tabs{position:absolute;top:67px;left:48px;right:0;height:35px;background:#181818;display:flex;border-bottom:1px solid #2b2b2b}
.tab{padding:0 18px;line-height:35px;font-size:13px;color:#8b8b8b;border-right:1px solid #2b2b2b}
.tab.on{background:#1f1f1f;color:#fff;box-shadow:inset 0 1px 0 #0078d4}
.vs-crumbs{position:absolute;top:102px;left:48px;height:22px;line-height:22px;padding-left:18px;font-size:12.5px;color:#a9a9a9}
.vs-code{position:absolute;top:128px;left:48px;right:0;font:13px/20px Menlo,monospace;color:#ccc}
.ln{height:20px;display:flex;white-space:pre}
.ln i{font-style:normal;width:52px;text-align:right;padding-right:22px;color:#6e7681;flex:none}
.ln span{padding-left:12px}
ck{color:#569cd6}cv{color:#9cdcfe}cf{color:#dcdcaa}cs{color:#ce9178}cp{color:#9cdcfe;font-style:italic}
cur{display:inline-block;width:2px;height:17px;background:#aeafad;vertical-align:-3px}
.vs-panel{overflow:hidden;position:absolute;left:48px;right:0;top:560px;bottom:22px;background:#181818;border-top:1px solid #2b2b2b}
.vs-panel-tabs{height:35px;display:flex;gap:22px;align-items:center;padding-left:20px;font-size:11.5px;letter-spacing:.04em;text-transform:uppercase;color:#8b8b8b}
.vs-panel-tabs .on{color:#e7e7e7;box-shadow:0 1px 0 #e7e7e7}
.vs-panel pre{padding:6px 20px;font:12.5px/18px Menlo,monospace;color:#cccccc}
.vs-panel pre b{color:#23d18b;font-weight:400}
.vs-status{position:absolute;left:0;right:0;bottom:0;height:22px;background:#181818;border-top:1px solid #2b2b2b;display:flex;gap:18px;align-items:center;padding:0 12px;font-size:12px;color:#a0a0a0}
.st-right{margin-left:auto}
.ov{position:absolute;z-index:6}
svg.wire{position:absolute;inset:0;width:1440px;height:900px;z-index:4;pointer-events:none;overflow:visible}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
"""


def page(title, note, css, pill, ask, done_card, done_marks):
    states = [
        ("Idle", "the pill hugs the notch; the pulse means a question is waiting",
         screen(CODE_FULL[:6], TERM_BEFORE, pill)),
        ("Asks", "the card drops from the notch at an ML decision; long text opens in a panel, never over the code or terminal",
         screen(CODE_BEFORE, TERM_BEFORE, ask)),
        ("Shows", "Claude wrote lines 7–8; the VS Code extension marks them; a line runs from the notch to them; click the card to jump and flash",
         screen(CODE_FULL, TERM_AFTER, done_card + done_marks, marked=(7, 8))),
    ]
    body = "".join(f'<div class="cap"><b>{i}. {n}</b>{d}</div>{s}' for i, (n, d, s) in enumerate(states, 1))
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Notch teacher: {title}</title>
<link rel="stylesheet" href="fonts.css">
<style>{BASE_CSS}{css}</style></head>
<body><div class="sheet-head">{title}<small>{note}</small></div>{body}<div style="height:24px"></div></body></html>"""


# Shared words, so the four styles differ only in look.
DID = "Claude loaded raw_cars.csv: 398 cars, 9 columns."
Q = "Which column would you drop?"
SUB = "The model will predict mpg from the rest."
CHOICES = ["name", "horsepower", "weight", "mpg"]
DONE = "Claude dropped <code>name</code> and 6 cars with no horsepower."

# Connector path: from the card's lower left to the end of lines 7–8 (x≈420, y≈268).
ROUTE = "M540 112 V200 L472 268 H424"
GAIDE_MARK = '<svg class="gm" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2"/></svg>'

STYLES = {}

# ---------------------------------------------------------------- A Blueprint
STYLES["a-blueprint"] = dict(
    title="A · Blueprint",
    note="the screen is a drawing sheet: dimension lines, callouts and a schematic of the data",
    css="""
.bp{font-family:"Barlow Semi Condensed",sans-serif;color:#eaf2ff}
.bp-pill{left:530px;top:0;width:380px;height:32px;background:#000;border-radius:0 0 14px 14px;display:flex;align-items:center;justify-content:space-between;padding:0 14px;outline:1px solid rgba(150,195,255,.45);outline-offset:-1px}
.bp-pill .gm{width:16px;height:16px;fill:none;stroke:#9cc8ff;stroke-width:1.6}
.bp-pill .tag{font:600 12px/1 "Barlow Semi Condensed";letter-spacing:.08em;text-transform:uppercase;color:#cfe3ff;display:flex;align-items:center;gap:7px}
.bp-pill .dot{width:7px;height:7px;border-radius:50%;background:#ffcf4a;box-shadow:0 0 0 0 rgba(255,207,74,.6);animation:bpPing 1.8s ease-out infinite}
.bp-ring{left:530px;top:0;width:380px;height:32px;border-radius:0 0 14px 14px;border:1px solid rgba(156,200,255,.7);border-top:0;animation:bpRing 2.4s cubic-bezier(.16,1,.3,1) infinite;transform-origin:50% 0}
@keyframes bpRing{0%{transform:scale(1);opacity:.9}100%{transform:scale(1.12,1.6);opacity:0}}
@keyframes bpPing{0%{box-shadow:0 0 0 0 rgba(255,207,74,.55)}100%{box-shadow:0 0 0 7px rgba(255,207,74,0)}}
.bp-card{left:496px;top:0;width:448px;background-color:#0d3358;background-image:linear-gradient(rgba(170,205,255,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(170,205,255,.07) 1px,transparent 1px);background-size:16px 16px;border:1px solid rgba(160,200,255,.55);border-top:0;border-radius:0 0 18px 18px;padding:44px 24px 18px;box-shadow:0 18px 40px -12px rgba(0,0,0,.6)}
.bp-card .did{font-size:14px;color:#a9c6ea;display:flex;gap:8px;align-items:center}
.bp-card .did svg{width:14px;height:14px;stroke:#7fd1a8;fill:none;stroke-width:2}
.bp-card h2{font:600 24px/1.15 "Barlow Semi Condensed";margin:12px 0 4px;letter-spacing:-.005em}
.bp-card .sub{font-size:15px;color:#bcd4f2}
.bp-opts{margin-top:14px;display:grid;grid-template-columns:1fr 1fr;gap:8px}
.bp-opt{height:40px;border:1px solid rgba(170,205,255,.5);border-radius:6px;display:flex;align-items:center;gap:10px;padding:0 12px;font:500 15px/1 "Atkinson Hyperlegible Mono",monospace;color:#eaf2ff;background:rgba(5,25,48,.55)}
.bp-opt em{font:600 12px/1 "Barlow Semi Condensed";font-style:normal;color:#9cc8ff;letter-spacing:.06em}
.bp-opt.hover{border-color:#ffcf4a;background:rgba(255,207,74,.1)}
.bp-more{margin-top:14px;padding-top:10px;border-top:1px dashed rgba(170,205,255,.35);display:flex;justify-content:space-between;font-size:14px;color:#a9c6ea}
.bp-more b{font-weight:600;color:#eaf2ff}
.bp-done{left:516px;top:0;width:408px;background:#0d3358;border:1px solid rgba(160,200,255,.55);border-top:0;border-radius:0 0 16px 16px;padding:40px 18px 12px;font-size:15px}
.bp-done code{font:500 14px "Atkinson Hyperlegible Mono";color:#ffdf8a}
.bp-done .meta{margin-top:4px;font-size:13px;color:#9cc8ff;letter-spacing:.04em}
.wire .dim{fill:none;stroke:#9cc8ff;stroke-width:1.2}
.wire .tick{stroke:#9cc8ff;stroke-width:1.2}
.wire text{font:600 11.5px "Barlow Semi Condensed";fill:#9cc8ff;letter-spacing:.08em}
.bp-box{left:104px;top:246px;width:318px;height:44px;border:1px dashed #9cc8ff;border-radius:3px;background:rgba(80,150,255,.09)}
.bp-schema{left:476px;top:300px;width:214px;padding:10px 12px 12px;border:1px solid rgba(160,200,255,.55);border-radius:8px;background:#0d3358;font-family:"Barlow Semi Condensed";color:#cfe3ff}
.bp-schema .t{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#9cc8ff}
.bp-cols{display:flex;gap:3px;margin:8px 0 6px}
.bp-cols i{flex:1;height:30px;border:1px solid #9cc8ff;border-radius:2px}
.bp-cols i.x{border-color:#ffcf4a;background:linear-gradient(to top right,transparent 47%,#ffcf4a 48%,#ffcf4a 52%,transparent 53%)}
.bp-schema .n{font-size:14px;display:flex;justify-content:space-between}
""",
    pill=f'<div class="ov bp-ring"></div><div class="ov bp bp-pill">{GAIDE_MARK}<span class="tag"><span class="dot"></span>1 question</span></div>',
    ask=f"""<div class="ov bp bp-card">
  <div class="did"><svg viewBox="0 0 16 16"><path d="M3 8.5l3 3 7-7"/></svg>{DID}</div>
  <h2>{Q}</h2><div class="sub">{SUB}</div>
  <div class="bp-opts">{''.join(f'<div class="bp-opt{" hover" if i == 0 else ""}"><em>{"ABCD"[i]}</em>{c}</div>' for i, c in enumerate(CHOICES))}</div>
  <div class="bp-more"><span>Why it matters: <b>open the panel</b></span><span>Step 3 of 7</span></div></div>""",
    done_card=f'<div class="ov bp bp-done">{DONE}<div class="meta">CLEAN.PY · LINES 7–8 · CLICK TO JUMP</div></div>',
    done_marks=f"""<svg class="wire" viewBox="0 0 1440 900"><path class="dim" d="{ROUTE}"/>
  <path class="tick" d="M534 112h12 M424 262v12"/><text x="548" y="170">DROP · L7–8</text></svg>
  <div class="ov bp-box"></div>
  <div class="ov bp-schema"><div class="t">Columns</div><div class="bp-cols">{'<i></i>' * 8}<i class="x"></i></div>
  <div class="n"><span>9 → 8 columns</span><span>398 → 392 rows</span></div></div>""",
)

# ------------------------------------------------------- B Dynamic Island
STYLES["b-island"] = dict(
    title="B · Dynamic Island",
    note="pure black, one shape that grows out of the notch and shrinks back",
    css="""
.di{font-family:-apple-system,BlinkMacSystemFont,sans-serif;color:#fff}
.di-pill{left:540px;top:0;width:360px;height:32px;background:#000;border-radius:0 0 16px 16px;display:flex;align-items:center;justify-content:space-between;padding:0 12px 0 14px;animation:diBreath 2.6s cubic-bezier(.16,1,.3,1) infinite}
.di-pill .gm{width:15px;height:15px;fill:none;stroke:#30d158;stroke-width:1.8}
.di-pill .r{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:#ff9f0a}
.di-pill .r i{width:6px;height:6px;border-radius:50%;background:#ff9f0a}
@keyframes diBreath{0%,100%{width:360px;left:540px;box-shadow:0 2px 10px rgba(0,0,0,.4)}45%{width:376px;left:532px;box-shadow:0 6px 18px rgba(0,0,0,.55)}}
.di-card{left:500px;top:0;width:440px;background:#000;border-radius:0 0 34px 34px;padding:46px 22px 20px;box-shadow:0 16px 40px rgba(0,0,0,.55)}
.di-card .did{font-size:13px;color:#98989d}
.di-card h2{font-size:22px;font-weight:600;letter-spacing:-.01em;margin:6px 0 2px}
.di-card .sub{font-size:14px;color:#98989d}
.di-opts{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.di-opt{height:36px;padding:0 16px;border-radius:18px;background:#1c1c1e;display:flex;align-items:center;font:500 14px/1 ui-monospace,Menlo,monospace;color:#fff}
.di-opt.hover{background:#2c2c2e}
.di-more{margin-top:16px;display:flex;justify-content:space-between;align-items:center;font-size:13px;color:#98989d}
.di-more b{color:#0a84ff;font-weight:500}
.di-done{left:540px;top:0;width:360px;background:#000;border-radius:0 0 24px 24px;padding:38px 18px 12px;font-size:14px;display:flex;gap:10px;align-items:flex-start}
.di-done .ok{flex:none;width:18px;height:18px;border-radius:50%;background:#30d158;display:grid;place-items:center;margin-top:1px}
.di-done .ok svg{width:10px;height:10px;stroke:#000;stroke-width:2.6;fill:none}
.di-done code{font:500 13px ui-monospace,Menlo,monospace}
.di-done .meta{font-size:12px;color:#98989d;margin-top:3px}
.wire .ln1{fill:none;stroke:rgba(255,255,255,.55);stroke-width:1}
.wire .end{fill:#fff}
.ln.mark{background:rgba(255,255,255,.07)}
.ln.mark i{color:#fff}
.di-chip{left:476px;top:302px;width:196px;padding:12px 14px;border-radius:18px;background:#000;font-size:12px;color:#98989d;box-shadow:0 8px 24px rgba(0,0,0,.45)}
.di-bars{display:flex;gap:3px;margin:8px 0}
.di-bars i{flex:1;height:22px;border-radius:4px;background:#3a3a3c}
.di-bars i.x{background:transparent;border:1px dashed #ff453a}
.di-chip b{color:#fff;font-weight:600}
""",
    pill=f'<div class="ov di di-pill">{GAIDE_MARK}<span class="r"><i></i>Question</span></div>',
    ask=f"""<div class="ov di di-card"><div class="did">{DID}</div><h2>{Q}</h2><div class="sub">{SUB}</div>
  <div class="di-opts">{''.join(f'<div class="di-opt{" hover" if i == 0 else ""}">{c}</div>' for i, c in enumerate(CHOICES))}</div>
  <div class="di-more"><span>Step 3 of 7</span><b>Why it matters</b></div></div>""",
    done_card=f"""<div class="ov di di-done"><span class="ok"><svg viewBox="0 0 10 10"><path d="M1.5 5.2l2.3 2.3L8.5 2.6"/></svg></span>
  <div>{DONE}<div class="meta">clean.py, lines 7–8. Click to see them.</div></div></div>""",
    done_marks=f"""<svg class="wire" viewBox="0 0 1440 900"><path class="ln1" d="M560 98 C 560 200, 470 268, 428 268"/><circle class="end" cx="428" cy="268" r="3"/></svg>
  <div class="ov di di-chip"><b>9 → 8 columns</b><div class="di-bars">{'<i></i>' * 8}<i class="x"></i></div>392 cars left of 398</div>""",
)

# ------------------------------------------------------------ C Transit line
STYLES["c-transit"] = dict(
    title="C · Transit line",
    note="the lesson is a route: the notch is the station, a coloured line runs to the code, choices are stops",
    css="""
.tr{font-family:"Atkinson Hyperlegible Next",sans-serif;color:#f4f6fb}
.tr-pill{left:510px;top:0;width:420px;height:32px;background:#000;border-radius:0 0 14px 14px;display:flex;align-items:center;justify-content:space-between;padding:0 12px}
.tr-pill .rd{width:18px;height:18px;border-radius:50%;border:4px solid #e2402f;background:#fff}
.tr-pill .rd.pulse{animation:trArrive 1.6s ease-in-out infinite}
@keyframes trArrive{0%,100%{border-color:#e2402f}50%{border-color:#ff8a70}}
.tr-pill .t{font:700 12px/1 "Atkinson Hyperlegible Next";color:#fff;display:flex;gap:8px;align-items:center}
.tr-pill .t i{font-style:normal;background:#e2402f;color:#fff;border-radius:4px;padding:3px 6px}
.tr-card{left:496px;top:0;width:448px;background:#0b1e3b;border-radius:0 0 20px 20px;padding:44px 24px 18px;box-shadow:0 18px 40px -10px rgba(0,0,0,.6)}
.tr-card .did{font-size:13.5px;color:#a8b6cf}
.tr-card h2{font:700 22px/1.2 "Atkinson Hyperlegible Next";margin:8px 0 2px}
.tr-card .sub{font-size:14px;color:#a8b6cf}
.tr-stops{position:relative;margin:16px 0 0 6px;padding-left:26px}
.tr-stops:before{content:"";position:absolute;left:6px;top:12px;bottom:12px;width:5px;border-radius:3px;background:#e2402f}
.tr-stop{position:relative;height:38px;display:flex;align-items:center;font:500 15px/1 "Atkinson Hyperlegible Mono";color:#f4f6fb}
.tr-stop:before{content:"";position:absolute;left:-26px;width:17px;height:17px;border-radius:50%;background:#0b1e3b;border:3px solid #fff;box-sizing:border-box;left:-24px}
.tr-stop.hover{color:#ffd166}
.tr-stop.hover:before{background:#ffd166;border-color:#ffd166}
.tr-more{margin-top:12px;padding-top:10px;border-top:1px solid #20365b;display:flex;justify-content:space-between;font-size:13.5px;color:#a8b6cf}
.tr-more b{color:#fff}
.tr-done{left:520px;top:0;width:400px;background:#0b1e3b;border-radius:0 0 18px 18px;padding:40px 18px 12px 18px;font-size:14.5px}
.tr-done code{font:500 13.5px "Atkinson Hyperlegible Mono";color:#ffd166}
.tr-done .meta{font-size:12.5px;color:#a8b6cf;margin-top:3px}
.wire .route{fill:none;stroke:#e2402f;stroke-width:5;stroke-linejoin:round;stroke-linecap:round}
.wire .stn{fill:#fff;stroke:#0b1e3b;stroke-width:3}
.ln.mark{background:rgba(226,64,47,.13)}
.ln.mark i{color:#ff8a70}
.tr-map{left:476px;top:304px;width:220px;padding:10px 12px;border-radius:12px;background:#0b1e3b;font-size:12.5px;color:#a8b6cf}
.tr-map b{color:#fff;font-weight:700}
.tr-cols{display:flex;gap:4px;margin:8px 0 6px}
.tr-cols i{flex:1;height:8px;border-radius:4px;background:#2f6fde}
.tr-cols i.x{background:#e2402f;opacity:.35}
""",
    pill='<div class="ov tr tr-pill"><span class="rd pulse"></span><span class="t"><i>3</i>Clean the data</span></div>',
    ask=f"""<div class="ov tr tr-card"><div class="did">{DID}</div><h2>{Q}</h2><div class="sub">{SUB}</div>
  <div class="tr-stops">{''.join(f'<div class="tr-stop{" hover" if i == 0 else ""}">{c}</div>' for i, c in enumerate(CHOICES))}</div>
  <div class="tr-more"><span>Stop 3 of 7</span><b>Why it matters</b></div></div>""",
    done_card=f'<div class="ov tr tr-done">{DONE}<div class="meta">clean.py, lines 7–8. Click to jump there.</div></div>',
    done_marks="""<svg class="wire" viewBox="0 0 1440 900"><path class="route" d="M540 98 V196 L470 266 H424"/>
  <circle class="stn" cx="420" cy="258" r="7"/><circle class="stn" cx="420" cy="278" r="7"/></svg>
  <div class="ov tr tr-map"><b>9 → 8 columns</b><div class="tr-cols"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i class="x"></i></div>392 of 398 cars stay</div>""",
)

# -------------------------------------------------------------- D Highlighter
STYLES["d-highlighter"] = dict(
    title="D · Highlighter",
    note="a white note on a dark screen, with one signal yellow for everything Gaide points at",
    css="""
.hl{font-family:"Archivo",sans-serif;color:#111}
.hl-pill{left:510px;top:0;width:420px;height:32px;background:#000;border-radius:0 0 14px 14px;display:flex;align-items:center;justify-content:space-between;padding:0 14px}
.hl-pill .gm{width:16px;height:16px;fill:none;stroke:#fff;stroke-width:1.7}
.hl-pill .t{display:flex;align-items:center;gap:8px;font:600 12.5px/1 "Archivo";color:#fff}
.hl-pill .t i{width:9px;height:9px;border-radius:2px;background:#ffd400;animation:hlBlink 1.4s steps(1) infinite}
.hl-under{left:672px;top:31px;width:96px;height:3px;border-radius:2px;background:#ffd400;animation:hlSweep 2.2s cubic-bezier(.16,1,.3,1) infinite}
@keyframes hlBlink{50%{opacity:.25}}
@keyframes hlSweep{0%{width:0;left:720px;opacity:1}70%{width:186px;left:627px;opacity:1}100%{width:186px;left:627px;opacity:0}}
.hl-card{left:500px;top:0;width:440px;background:#fff;border-radius:0 0 16px 16px;padding:0 0 16px;box-shadow:0 14px 34px rgba(0,0,0,.5);overflow:hidden}
.hl-card .cap2{height:32px;background:#000}
.hl-card .in{padding:12px 22px 0}
.hl-card .did{font-size:13px;color:#555}
.hl-card h2{font:700 23px/1.15 "Archivo";letter-spacing:-.015em;margin:8px 0 2px}
.hl-card h2 mark{background:linear-gradient(transparent 55%,#ffd400 55%);color:inherit;padding:0 2px}
.hl-card .sub{font-size:14px;color:#444}
.hl-opts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}
.hl-opt{height:40px;border:1.5px solid #111;border-radius:8px;display:flex;align-items:center;padding:0 14px;font:500 14px/1 Menlo,monospace}
.hl-opt.hover{background:#ffd400}
.hl-more{margin-top:14px;display:flex;justify-content:space-between;font-size:13px;color:#555}
.hl-more b{color:#111;text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:1.5px}
.hl-done{left:520px;top:0;width:400px;background:#fff;border-radius:0 0 14px 14px;overflow:hidden;box-shadow:0 10px 26px rgba(0,0,0,.5);font-size:14.5px}
.hl-done .cap2{height:32px;background:#000}
.hl-done .in{padding:9px 16px 11px}
.hl-done code{font:600 13px Menlo,monospace;background:#ffd400;padding:0 3px;border-radius:2px}
.hl-done .meta{font-size:12.5px;color:#555;margin-top:2px}
.wire .yl{fill:none;stroke:#ffd400;stroke-width:2.5;stroke-linecap:round}
.wire .yh{fill:#ffd400}
.ln.mark span{background:rgba(255,212,0,.2);box-shadow:inset 0 -2px 0 #ffd400}
.ln.mark i{color:#ffd400}
.hl-note{left:476px;top:302px;width:206px;padding:12px 14px;border-radius:10px;background:#fff;font-size:12.5px;color:#444;box-shadow:0 8px 22px rgba(0,0,0,.45)}
.hl-note b{color:#111;font-size:14px}
.hl-cols{display:flex;gap:3px;margin:8px 0 6px}
.hl-cols i{flex:1;height:22px;border:1.5px solid #111;border-radius:3px}
.hl-cols i.x{background:#ffd400;border-color:#ffd400;position:relative}
""",
    pill=f'<div class="ov hl hl-pill">{GAIDE_MARK}<span class="t"><i></i>A question for you</span></div><div class="ov hl-under"></div>',
    ask=f"""<div class="ov hl hl-card"><div class="cap2"></div><div class="in"><div class="did">{DID}</div>
  <h2>Which column would you <mark>drop</mark>?</h2><div class="sub">{SUB}</div>
  <div class="hl-opts">{''.join(f'<div class="hl-opt{" hover" if i == 0 else ""}">{c}</div>' for i, c in enumerate(CHOICES))}</div>
  <div class="hl-more"><span>Step 3 of 7</span><b>Why it matters</b></div></div></div>""",
    done_card=f'<div class="ov hl hl-done"><div class="cap2"></div><div class="in">{DONE}<div class="meta">clean.py, lines 7–8. Click to jump there.</div></div></div>',
    done_marks="""<svg class="wire" viewBox="0 0 1440 900"><path class="yl" d="M540 108 V196 L470 266 H428"/><path class="yh" d="M420 266 l10 -6 v12z"/></svg>
  <div class="ov hl hl-note"><b>9 → 8 columns</b><div class="hl-cols"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i class="x"></i></div>name is gone: it names a car, it does not predict mpg.</div>""",
)

if __name__ == "__main__":
    for slug, st in STYLES.items():
        html = page(st["title"], st["note"], st["css"], st["pill"], st["ask"], st["done_card"], st["done_marks"])
        (HERE / f"{slug}.html").write_text(html)
        print("wrote", slug)
