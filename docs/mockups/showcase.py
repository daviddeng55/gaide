"""Screenshots of the built notch teacher: the real overlay's pictures (GAIDE_SMOKE_NOTCH=<dir>) laid over the fake
VS Code and browser screens of the mockups, at the Mac's 1470 × 956 points.
python3 docs/mockups/showcase.py <dir with the overlay pictures>  →  <dir>/scene-*.html (render each with headless Chrome)."""
import sys
from pathlib import Path

from build import BASE_CSS, screen, CODE_FULL, TERM_BEFORE
from apple import APPLE_CSS, TL
from split import TERM_CLAUDE, CODE_CLAUDE
from intel import INTEL_CSS, S_BROWSER

W, H = 1470, 956
FIT_CSS = f"""
body{{width:{W}px;background:#000}}
.screen,.br{{width:{W}px;height:{H}px}}
.notch{{left:{(W - 186) // 2}px}}
.ov-shot{{position:absolute;inset:0;width:{W}px;height:{H}px;z-index:50}}
/* The VS Code helper (0.9.0) marks Claude's line in the glow's purple. */
.ln.mark{{background:rgba(188,130,243,.16);box-shadow:inset 3px 0 0 rgba(198,134,255,.95)}}
"""
PROMPT = TERM_BEFORE  # ends with the prompt on the terminal's last line (y ≈ 826)

SCENES = {
    "1-guess-glow": screen(CODE_FULL[:6], PROMPT, TL),
    "1-guess": screen(CODE_FULL[:6], PROMPT, TL),
    "2-command": screen(CODE_FULL, PROMPT + "<cur></cur>", TL),
    "3-click": screen(CODE_FULL, PROMPT, TL),
    "4-browser": S_BROWSER.split('<div class="ov ap gw')[0] + "</div>",
    "5-code-idea": screen(CODE_FULL[:6], PROMPT, TL),
    "6-code-lines": screen(CODE_FULL[:6], PROMPT + "<cur></cur>", TL),
    # The VS Code helper (0.9.0) boxes the words the card names in pink.
    "7-claude": screen([l.replace("<cf>dropna</cf>", '<cf style="outline:2px solid rgba(255,103,120,.95);background:rgba(255,103,120,.14);border-radius:4px">dropna</cf>') for l in CODE_CLAUDE], TERM_CLAUDE, TL, marked=(7,)),
}

if __name__ == "__main__":
    out = Path(sys.argv[1])
    for name, bg in SCENES.items():
        shot = out / f"{name}.png"
        if not shot.exists():
            continue
        # The background, then the overlay picture on top (the screen's own drawings stay in the background).
        html = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>{name}</title>
<style>{BASE_CSS}{APPLE_CSS}{INTEL_CSS}{FIT_CSS}</style></head>
<body><div style="position:relative;width:{W}px;height:{H}px;overflow:hidden">{bg}<img class="ov-shot" src="{shot.name}" alt=""></div></body></html>"""
        (out / f"scene-{name}.html").write_text(html)
        print("wrote", f"scene-{name}.html")
