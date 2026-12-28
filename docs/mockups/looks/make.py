"""Six drafts for Gaide's two looks (Glow and Terminal), one page each: python3 docs/mockups/looks/make.py <icons.json> <out dir>
The same app page, notch and cards in each; only the style changes. Render each page with headless Chrome at 1800x1060."""
import json, sys
from pathlib import Path
HERE = Path(__file__).parent.resolve(); ICONS = json.loads(Path(sys.argv[1]).read_text()); OUT = Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)

W = "rgb(255 255 255 / .85)"
def art(bg, body): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g{abs(hash(body))}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{bg[0]}"/><stop offset=".55" stop-color="{bg[1]}"/><stop offset="1" stop-color="{bg[2]}"/></linearGradient></defs><rect width="320" height="180" fill="url(#g{abs(hash(body))})"/>{body}</svg>'
def bub(x, y, w, f, l, cut=False):
    r = f'<rect x="{x}" y="{y}" width="{w}" height="28" rx="14" fill="{f}"/>' + "".join(f'<rect x="{x+14}" y="{y+9+j*7}" width="{(w-28)*(.55 if j else .85)}" height="3.5" rx="1.7" fill="{l}"/>' for j in (0, 1))
    return r + (f'<line x1="{x-6}" y1="{y+14}" x2="{x+w+6}" y2="{y+14}" stroke="#fff" stroke-width="3"/>' if cut else "")
SPAM = art(("#0f7a5c", "#1fa37a", "#4cc79a"), bub(150, 18, 150, "rgb(255 255 255 / .92)", "rgb(20 40 90 / .35)") + bub(24, 58, 150, "rgb(255 255 255 / .6)", "rgb(20 40 90 / .35)") + bub(24, 98, 190, "#ff6b4a", W, True))
dots = [[34,44],[48,58],[56,40],[70,66],[78,52],[92,74],[100,62],[112,84],[120,70],[134,92],[142,80],[150,100],[162,88],[170,108],[182,96],[190,118],[204,106],[212,124],[224,116],[232,132],[246,124],[256,142],[268,134]]
CAR = art(("#1f4fd6", "#2f6fed", "#5aa2ff"), "".join(f'<circle cx="{x}" cy="{y}" r="4.6" fill="{W}"/>' for x, y in dots) + '<line x1="20" y1="42" x2="300" y2="150" stroke="#ff6b4a" stroke-width="5" stroke-linecap="round"/>')
PEAK = art(("#1b2a4a", "#3a5a8c", "#7fa6d6"), '<path d="M0 180 L70 96 L104 128 L176 34 L250 118 L280 96 L320 140 L320 180 Z" fill="rgb(255 255 255 / .35)"/><path d="M0 180 L96 120 L140 150 L206 84 L320 168 L320 180 Z" fill="rgb(255 255 255 / .22)"/><path d="M176 34 L154 62 L166 58 L176 68 L188 58 L198 64 Z" fill="#fff"/><line x1="176" y1="34" x2="176" y2="10" stroke="#fff" stroke-width="3"/><path d="M176 10 L200 18 L176 26 Z" fill="#ff6b4a"/>')
m = "M160 58 C120 50 82 62 74 92 C70 112 92 128 116 126 C136 124 148 114 160 104 C172 114 184 124 204 126 C228 128 250 112 246 92 C238 62 200 50 160 58 Z"
MASK = art(("#3a1d8a", "#6b2fc0", "#b04ad8"), f'<path d="{m}" fill="#1a1030"/><path d="M160 58 C120 50 82 62 74 92 C70 112 92 128 116 126 C136 124 148 114 160 104 Z" fill="#fff"/><ellipse cx="118" cy="94" rx="16" ry="9" fill="#4a8cff"/><ellipse cx="202" cy="94" rx="16" ry="9" fill="#ff3b3b"/><path d="M272 36 L258 70 L270 70 L262 100 L286 60 L273 60 L282 36 Z" fill="#ffe08a"/>')
WATCH = art(("#5a1020", "#a01c34", "#e0485e"), '<rect x="70" y="24" width="180" height="96" rx="10" fill="rgb(255 255 255 / .2)" stroke="#fff" stroke-width="4"/><path d="M146 48 L182 72 L146 96 Z" fill="#fff"/>' + "".join(f'<rect x="{70+i*47}" y="134" width="39" height="26" rx="5" fill="{"#ffe08a" if i == 0 else "rgb(255 255 255 / .55)"}"/>' for i in range(4)))

def ic(n, c="ic"): return f'<svg class="{c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">{ICONS[n]}</svg>'
def course(a, t, meta, h, act="Start", pct=0): return f'<li><span class="th"><span class="art">{a}</span><span class="time">about {h} h</span>{f"""<span class="pr"><i style="width:{pct}%"></i></span>""" if pct else ""}</span><b>{t}</b><span class="me">{meta}</span><span class="ac">{act}</span></li>'

BODY = f'''
<div class="rim win"><div class="in">
  <aside><div class="lights"><i></i><i></i><i></i></div>
    <a class="on">{ic("house")}Home</a><p class="lab">Projects</p><a class="pj"><span class="pie"></span><span class="nm">Car Fuel Use Predictor</span></a>
    <div class="sp"></div>
    <div class="stat"><b><i class="dot"></i>Guiding</b><span>Look at the data before you use it</span></div>
    <a>{ic("lightbulb")}Ideas</a><a>{ic("award")}Skills</a><a>{ic("settings")}Settings</a></aside>
  <main><h1>What do you want to build?</h1><p class="sub">Pick one to start, or make a project about something you like.</p>
    <section class="fr" data-t="Start here"><h3>Start here</h3><div class="feat"><span class="th big"><span class="art">{SPAM}</span><span class="time">5 chapters · about 15 h</span></span>
      <div><h2>Spam Catcher</h2><p>Build a filter that catches spam texts, test it on texts you write yourself, trick it like a spammer would, then fix it.</p><span class="me">5 chapters · Turning text into numbers</span><span class="btn pri">Start</span></div></div></section>
    <section class="fr" data-t="More courses"><h3>More courses</h3><ul>{course(CAR,"Car Fuel Use Predictor","8 parts · Cleaning real data",5,"Continue · 10 of 55 done",18)}{course(PEAK,"Everest or Bust","8 parts · Cleaning real data",4)}{course(MASK,"Hero or Villain?","7 parts · Words into columns",4)}{course(WATCH,"What Should I Watch Next?","7 parts · Words that matter",4)}</ul></section></main>
</div></div>
<div class="rest"><div class="rim nt"><div class="in"><span class="mark"></span><span>11/55</span></div></div></div>
<div class="rim card hang"><div class="in">
  <div class="bar"><span class="tr"><i style="width:62%"></i></span><span>6 of 8</span></div>
  <h2 class="ti">Look at the messages</h2><span class="lab">Why this step</span><p>Each line of output is something to know before you build: how rare spam is, what it says, and what to clean.</p>
  <div class="gs"><span class="lab">Guess first</span><p class="q">Of 5,572 real text messages, how many do you think are spam?</p><span class="ch">About 1 in 2</span><span class="ch pk">{ic("check")}About 1 in 8</span><span class="ch">About 1 in 100</span></div>
  <div class="ft"><span class="btn pri">Next{ic("arrow-right")}</span></div></div></div>
<div class="rim card code"><div class="in">
  <div class="bar"><span class="tr"><i style="width:75%"></i></span><span>7 of 8</span></div>
  <h2 class="ti">Remove the repeats and mark spam as 1</h2><p class="lab">The last lines. Copy takes every page's lines at once:</p>
  <pre><span>df["spam"] = (df["label"] == "spam").astype(int)</span><em><code>.astype(int)</code> turns True and False into 1 and 0.</em><span>df["length"] = df["message"].str.len()</span><em><code>.str.len()</code> is the number of characters in each message.</em></pre>
  <span class="cp">{ic("copy")}Copy</span><div class="ft"><span class="btn">{ic("chevron-left")}</span><span class="btn pri">Done{ic("arrow-right")}</span></div></div></div>'''

BASE = '''
@font-face{font-family:Departure;src:url(FONTS/departure-mono.woff2)}@font-face{font-family:Pixelify;src:url(FONTS/pixelify-sans.woff2)}
@property --a{syntax:"<angle>";inherits:false;initial-value:200deg}
*{box-sizing:border-box;margin:0;padding:0}body{width:1800px;height:1060px;position:relative;overflow:hidden;font:400 13px/1.4 var(--f);-webkit-font-smoothing:antialiased;background:var(--desk);color:var(--ink)}
ul{list-style:none}.ic{width:16px;height:16px;flex:none}
.rim{position:absolute}.rim>.in{position:relative;height:100%;background:var(--bg)}
.win{left:36px;top:92px;width:1172px;height:876px}.win>.in{display:flex;overflow:hidden}
aside{width:212px;padding:16px 12px 12px;display:flex;flex-direction:column;gap:3px;background:var(--side);border-right:1px solid var(--line);flex:none}
.lights{display:flex;gap:8px;padding:0 4px 18px}.lights i{width:12px;height:12px;border-radius:50%;background:var(--fill2)}
aside a{display:flex;align-items:center;gap:10px;height:34px;padding:0 10px;color:var(--ink2);border-radius:var(--r1);white-space:nowrap}aside a.on{background:var(--fill);color:var(--ink);font-weight:600}
aside a.pj{color:var(--ink);font-size:12.5px}.nm{overflow:hidden;text-overflow:ellipsis}.pie{width:14px;height:14px;flex:none;border-radius:50%;background:conic-gradient(var(--acc) 18%,var(--fill2) 0)}.lab{color:var(--ink2);font-weight:600;font-size:12.5px}aside .lab{padding:16px 10px 4px;font-weight:400}
.sp{flex:1}.stat{background:var(--fill);border-radius:var(--r2);padding:12px;margin-bottom:10px;display:grid;gap:3px;color:var(--ink2);font-size:12.5px}.stat b{color:var(--ink);display:flex;gap:8px;align-items:center;font-size:13px}.dot{width:8px;height:8px;border-radius:50%;background:var(--ok)}
main{flex:1;padding:50px 44px 0;min-width:0}h1{font-size:31px;line-height:1.15;letter-spacing:-.02em;font-weight:700}.sub{font-size:15px;color:var(--ink2);margin:7px 0 26px}
h3{font-size:13px;font-weight:600;color:var(--ink2);margin-bottom:11px}.feat{display:grid;grid-template-columns:424px 1fr;gap:30px;align-items:center;margin-bottom:32px}.feat h2{font-size:23px;letter-spacing:-.02em}.feat p{margin:5px 0 9px;font-size:14px}
.th{position:relative;display:block;aspect-ratio:16/9;border-radius:var(--r2);overflow:hidden}.th .art,.th .art>*{position:absolute;inset:0;width:100%;height:100%;display:block}.time{position:absolute;right:8px;bottom:8px;padding:2px 8px;border-radius:7px;background:rgb(0 0 0/.6);color:#fff;font-weight:600;font-size:12px}.pr{position:absolute;left:0;right:0;bottom:0;height:4px;background:rgb(255 255 255/.35)}.pr i{display:block;height:100%;background:var(--acc)}
ul{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}li b{display:block;margin-top:10px;font-size:14px;line-height:1.3}.me{display:block;color:var(--ink2);font-size:12.5px;margin-top:2px}.ac{display:block;margin-top:6px;font-weight:600;color:var(--acc);font-size:13px}
.btn{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 17px;border-radius:var(--rb);background:var(--fill2);color:var(--ink);font-weight:600}.btn.pri{background:var(--pri);color:var(--onpri)}.feat .btn{margin-top:15px}
.card{width:480px}.card>.in{padding:20px 22px 20px}.bar{display:flex;align-items:center;gap:12px;color:var(--ink2);font-weight:600;font-size:12.5px;margin-bottom:13px}.tr{flex:1;height:4px;border-radius:9px;background:var(--fill2)}.tr i{display:block;height:100%;border-radius:9px;background:var(--prog)}
.ti{font-size:20px;line-height:1.25;letter-spacing:-.02em;margin-bottom:5px}.card p{font-size:14px;line-height:1.45}.gs{background:var(--fill);border-radius:var(--r2);padding:13px 14px 14px;margin-top:14px}.q{font-weight:600;margin:2px 0 10px}
.ch{display:flex;align-items:center;gap:7px;height:36px;padding:0 14px;border-radius:var(--rb);background:var(--fill2);margin-top:8px;font-weight:500}.ft{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}.ft .btn{height:34px}.ft .btn:not(.pri){padding:0 10px}
.hang{left:1262px;top:0}.hang>.in{padding-top:46px}.code{left:1262px;top:578px}
pre{margin:9px 0 10px;padding:12px 13px;border-radius:var(--r2);background:var(--codebg);font:400 12.5px/1.5 var(--mono);white-space:pre-wrap}pre span{display:block}pre em{display:block;font:400 13px/1.35 var(--note);color:var(--acc);margin:1px 0 7px 14px}pre em:last-child{margin-bottom:0}pre code{font:400 12px var(--mono)}
.cp{display:flex;align-items:center;gap:8px;height:34px;padding:0 14px;border-radius:var(--rb);background:var(--fill2);font-weight:600}
.rest{position:absolute;left:36px;width:1172px;top:0;height:40px}.nt{left:50%;transform:translateX(-50%);width:310px;height:34px}.nt>.in{display:flex;justify-content:space-between;align-items:center;padding:0 14px;color:rgb(235 235 245/.7);background:#000;font-weight:600;font-size:12px}.mark{width:16px;height:16px;border-radius:4px;background:linear-gradient(160deg,#8d9fff,#bc82f3 55%,#ff6778)}
'''
SANS = '-apple-system,"SF Pro Text",sans-serif'; MONO = 'ui-monospace,"SF Mono",Menlo,monospace'
GLOW = '''
:root{--g:#bc82f3,#f5b9ea,#8d9fff,#aa6eee,#ff6778,#ffba71,#c686ff,#bc82f3;--f:SANS;--note:SANS;--mono:MONO;--r1:10px;--r2:16px;--rb:99px;--prog:linear-gradient(90deg,#8d9fff,#bc82f3,#ff6778)}
.rim{padding:1.5px;background:conic-gradient(from var(--a),var(--g))}.rim::before{content:"";position:absolute;inset:-5px -7px -10px;z-index:-1;border-radius:inherit;background:inherit;filter:blur(18px);opacity:var(--haze)}
.rim{isolation:isolate}.win{border-radius:22px}.win>.in{border-radius:20.5px}.code{border-radius:28px}.code>.in{border-radius:26.5px}.hang{border-radius:0 0 34px 34px;padding-top:0}.hang>.in{border-radius:0 0 32.5px 32.5px}.nt{border-radius:0 0 17px 17px;padding-top:0}.nt>.in{border-radius:0 0 15.5px 15.5px}
'''.replace("SANS", SANS).replace("MONO", MONO)
DARK = ':root{--ink:rgb(255 255 255/.93);--ink2:rgb(235 235 245/.62);--line:rgb(255 255 255/.09);--fill:rgb(120 120 128/.2);--fill2:rgb(120 120 128/.34);--acc:#c99bff;--ok:#30d158;--pri:#fff;--onpri:#000;--codebg:rgb(120 120 128/.2)}'
def poly(s, n, top=True):
    """Corners cut in square steps (s px, n steps), as clip-path."""
    p = []
    st = [(i * s, (n - i) * s) for i in range(n + 1)]
    def corner(fx, fy, rev):
        q = []
        for i in range(n):
            q += [(i, n - i), (i + 1, n - i)] if False else [(i, n - i), (i, n - i - 1)] if False else [((i) * s, (n - i) * s), ((i + 1) * s, (n - i) * s)]
        q += [(n * s, 0)]
        q = [(fx(x), fy(y)) for x, y in q]
        return q[::-1] if rev else q
    L, R = (lambda x: f"{x}px"), (lambda x: f"calc(100% - {x}px)")
    p += corner(L, L, False) if top else [("0px", "0px")]
    p += corner(R, L, True) if top else [("100%", "0px")]
    p += corner(R, R, False) + corner(L, R, True)
    return "polygon(" + ",".join(f"{a} {b}" for a, b in p) + ")"
def term(px, n):
    return f'.rim{{padding:2px;background:var(--edge);clip-path:{poly(px,n)}}}.rim>.in{{clip-path:{poly(px,n)}}}.hang,.nt{{padding-top:0;clip-path:{poly(px,n,False)}}}.hang>.in,.nt>.in{{clip-path:{poly(px,n,False)}}}'
TB = ''':root{--r1:0;--r2:0;--rb:0;--prog:var(--acc)}.lights i,.pie,.dot,.mark,.time,.tr,.tr i{border-radius:0}h1,h2,.ti{letter-spacing:0;font-weight:400}b,.lab,h3,.btn,.ch,.cp,.ac,.time,.q,.bar,aside a.on,.nt>.in{font-weight:400!important}
.mark{background:var(--acc);clip-path:polygon(0 0,25% 0,25% 12.5%,50% 12.5%,50% 25%,75% 25%,75% 37.5%,100% 37.5%,100% 62.5%,75% 62.5%,75% 75%,50% 75%,50% 87.5%,25% 87.5%,25% 100%,0 100%)}canvas{image-rendering:pixelated}pre em{margin-left:14px}
.tr{height:10px;background:repeating-linear-gradient(90deg,var(--fill2) 0 8px,transparent 8px 11px)}.tr i{background:repeating-linear-gradient(90deg,var(--acc) 0 8px,transparent 8px 11px)}.ti::before{content:"> ";color:var(--acc)}'''
D = {
"glow-1-black": ("Glow 1 · Black", GLOW + DARK + ':root{--desk:#3a3a42;--bg:#000;--side:#0c0c0e;--haze:.6}'),
"glow-2-white": ("Glow 2 · White", GLOW + ':root{--desk:#d9d8e0;--bg:#fff;--side:linear-gradient(170deg,#f6f1ff,#fdf1f6 55%,#fff6ee);--haze:.75;--ink:#1d1d1f;--ink2:rgb(0 0 0/.58);--line:rgb(0 0 0/.07);--fill:rgb(118 90 160/.075);--fill2:rgb(118 90 160/.13);--acc:#8a3fd1;--ok:#248a3d;--pri:#1d1d1f;--onpri:#fff;--codebg:rgb(118 90 160/.075)}aside a.on{background:#fff;box-shadow:0 1px 3px rgb(60 30 90/.16)}.hang>.in::before{content:"";position:absolute;left:50%;top:0;width:200px;height:32px;transform:translateX(-50%);background:#000;border-radius:0 0 14px 14px}'),
"glow-3-aurora": ("Glow 3 · Aurora", GLOW + DARK + ''':root{--desk:#3a3a42;--bg:radial-gradient(60% 55% at 0% 0%,#5b3f9e,transparent 70%),radial-gradient(55% 60% at 100% 8%,#8a3a63,transparent 70%),radial-gradient(60% 60% at 85% 100%,#7d4a2c,transparent 70%),radial-gradient(60% 60% at 10% 100%,#2f3f94,transparent 70%),#17131f;--side:rgb(0 0 0/.24);--haze:.35;--fill:rgb(255 255 255/.1);--fill2:rgb(255 255 255/.17);--codebg:rgb(0 0 0/.32);--ink2:rgb(255 255 255/.76);--acc:#e6ccff;--line:rgb(255 255 255/.12)}.rim{background:rgb(255 255 255/.3)}.rim::before{background:conic-gradient(from var(--a),var(--g))}'''),
"terminal-1-phosphor": ("Terminal 1 · Phosphor", TB + term(4, 3) + ':root{--f:Departure;--note:Departure;--mono:Departure;--desk:#2a2d2b;--bg:#050a06;--side:#050a06;--edge:#38e07b;--ink:#b6ffd0;--ink2:#4fae74;--line:#1c5a35;--fill:#0b1f12;--fill2:#143a22;--acc:#4dff94;--ok:#4dff94;--pri:#4dff94;--onpri:#04140a;--codebg:#0b1f12}h1{font-size:33px}.feat h2{font-size:27px}.ti{font-size:22px}.win>.in::after,.card>.in::after{content:"";position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgb(0 0 0/.22) 0 1px,transparent 1px 3px)}pre,pre code,pre em{font-size:12.5px}.time{background:#050a06;color:var(--acc)}aside a.on{background:var(--acc);color:#04140a}.ch.pk{background:var(--acc);color:#04140a}', "mono", 80),
"terminal-2-color-pixels": ("Terminal 2 · Colour pixels", TB + term(3, 3) + f':root{{--f:{MONO};--note:{SANS};--mono:{MONO};--desk:#33363b;--bg:#0d1117;--side:#0a0d12;--edge:#2f8f46;--ink:#e6edf3;--ink2:#8b949e;--line:#21262d;--fill:#161b22;--fill2:#222a33;--acc:#3fb950;--ok:#3fb950;--pri:#3fb950;--onpri:#04140a;--codebg:#161b22}}h1,h2,.ti,.mark{{font-family:Pixelify}}h1{{font-size:38px}}.feat h2{{font-size:31px}}.ti{{font-size:25px}}aside a,.stat,.me,.lab,.stat b{{font-size:12px}}aside a.pj{{font-size:11px}}.sub{{font-size:13.5px}}.feat p,.card p{{font-size:13px}}li b{{font-size:12.5px}}.me,.ac{{font-size:11.5px}}.time{{background:#0d1117;color:#e6edf3;font-size:11.5px}}.ch.pk{{background:#12391c;color:#7ee787}}', "color", 64),
"terminal-3-boxes": ("Terminal 3 · Boxes", TB + ':root{--f:Departure;--note:Departure;--mono:Departure;--desk:#2a2d2b;--bg:#000;--side:#000;--edge:#2ea05a;--ink:#d8ffe4;--ink2:#6fb58a;--line:#2ea05a;--fill:transparent;--fill2:#0f3a20;--acc:#41e07f;--ok:#41e07f;--pri:#41e07f;--onpri:#000;--codebg:transparent}.rim{padding:1px;background:var(--edge)}.rim>.in{outline:1px solid var(--edge);outline-offset:-5px}.hang,.nt{padding-top:0}.nt>.in{outline:0}.win>.in{padding:5px}h1{font-size:33px}.feat h2{font-size:27px}.ti{font-size:22px}main{padding-top:36px}.fr{position:relative;border:1px solid var(--edge);padding:22px 18px 16px;margin-bottom:24px}.fr h3{position:absolute;top:-10px;left:14px;background:#000;padding:0 8px;color:#ffc857;font-size:14px}.feat{margin:0;grid-template-columns:390px 1fr;gap:24px}ul{gap:14px}.sub{margin-bottom:28px}.gs,pre,.stat{border:1px solid var(--edge)}.lab{color:#ffc857}aside a.on,.ch.pk{background:var(--acc);color:#000}.ch{background:transparent;border:1px solid var(--edge);height:32px;margin-top:6px}.btn:not(.pri),.cp{background:transparent;border:1px solid var(--edge)}pre,pre code,pre em{font-size:12.5px}.time{background:#000;color:var(--ink)}li b{font-size:13.5px}.me{font-size:12px}', "mono", 80),
}
PIX = '''<script>
const MODE="%s",N=%d,PAL=[[4,16,9],[16,62,34],[38,140,76],[77,255,148]],B=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
function pix(svg,w,h,f){return new Promise(r=>{const s=svg.cloneNode(true);s.setAttribute("xmlns","http://www.w3.org/2000/svg");s.setAttribute("width",w*4);s.setAttribute("height",h*4);if(f==="icon")s.style.color=getComputedStyle(svg).color;const i=new Image;i.onload=()=>{const c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d",{willReadFrequently:true});x.drawImage(i,0,0,w,h);const d=x.getImageData(0,0,w,h),p=d.data;for(let k=0;k<p.length;k+=4){const n=k/4,X=n%%w,Y=n/w|0,t=(B[(Y%%4)*4+X%%4]+.5)/16;if(f==="icon"){p[k+3]=p[k+3]>95?255:0}else if(f==="mono"){const l=(.3*p[k]+.59*p[k+1]+.11*p[k+2])/255,v=Math.max(0,Math.min(3,Math.floor(Math.max(0,l-.12)/.88*3+t*.95)));[p[k],p[k+1],p[k+2]]=PAL[v]}else for(let q=0;q<3;q++)p[k+q]=Math.min(255,Math.round((p[k+q]/255*6)+(t-.5)*.7)/6*255)}x.putImageData(d,0,0);c.className=svg.getAttribute("class")||"";svg.replaceWith(c);r()};i.src="data:image/svg+xml;utf8,"+encodeURIComponent(new XMLSerializer().serializeToString(s))})}
document.fonts.ready.then(async()=>{for(const s of document.querySelectorAll(".art>svg"))await pix(s,N,Math.round(N*9/16),MODE);for(const s of document.querySelectorAll("svg.ic"))await pix(s,16,16,"icon");document.title="ready"})
</script>'''
for k, (name, css, *px) in D.items():
    (OUT / f"{k}.html").write_text(f'<!doctype html><meta charset="utf-8"><title>{name}</title><style>{BASE.replace("FONTS", HERE.as_uri())}{css}</style>{BODY}{PIX % (px[0], px[1]) if px else ""}')
print(*D, sep="\n")
