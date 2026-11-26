import json, sys
E = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else {}
def ex(key, fallback="It runs with no error."):
    return E.get(key, fallback)


import re as _re
_WORDS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five".split()
def _count(expect, code):
    """The "N lines in colour" in a write step's text, counted from its code (blank lines too, as the editor shows them)."""
    n = len(code.strip("\n").split("\n"))
    return _re.sub(r"^\S+?(?=( more)? lines? in colour)", _WORDS[n].capitalize(), expect)

def W(title, file, why, expect, code, explain, blanks=None, think=None, search=None):
    s = {"type": "write", "title": title, "file": file, "why": why, "expect": _count(expect, code), "code": code.strip("\n"), "explain": explain}
    if blanks: s["blanks"] = blanks.strip("\n"); s["think"] = think
    if search: s["search"] = search
    return s

def G(title, file, why, expect, code, explain):
    return {"type": "given", "title": title, "file": file, "why": why, "expect": expect, "code": code.strip("\n"), "explain": explain}

def R(title, file, why, expect, makes, guess=None, look=None, recall=None):
    s = {"type": "run", "title": title, "file": file, "why": why, "expect": expect, "makes": makes}
    if look: s["look"] = look
    if recall:
        q, c, a, e = recall
        s.update({"recall": q, "recallChoices": c, "recallAnswer": a, "recallExplain": e})
    if guess:
        q, c, a, e = guess
        s["guess"] = {"question": q, "choices": c, "answer": a, "explain": e}
    return s

def C(title, file, why, expect, replaces, line):
    return {"type": "change", "title": title, "file": file, "why": why, "expect": expect, "replaces": replaces, "line": line}

def blank(code, *pairs):
    for old, new in pairs:
        assert old in code, old
        code = code.replace(old, new, 1)
    return code

