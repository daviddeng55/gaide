// Redaction filter (from Gloss): runs on every piece of text before it's sent to a cloud model.

// SIN and PIN only match in capitals, so "sin x" in calculus notes is left alone.
const SENSITIVE_WORDS = /\b(?:(?:[Pp]assword|[Pp]asscode|[Pp]asswd|[Ss]ocial [Ii]nsurance|[Ss]ecurity [Cc]ode|PASSWORD|CVV|CVC)|SIN|PIN)\b/;

/** Card-like numbers: 4 groups of 4 (or similar) digits separated by spaces or dashes. */
const CARD_LIKE = /\b\d{4}[ -]\d{4,6}[ -]\d{4,5}(?:[ -]\d{1,4})?\b/g;
/** SIN / phone-like groups: 3-3-3 or 3-3-4 digits with separators. */
const GROUPED_DIGITS = /\b\d{3}[ -]\d{3}[ -]\d{3,4}\b/g;
/** Long unbroken digit strings (9+), e.g. account or card numbers typed without spaces. */
const LONG_DIGITS = /\b\d{9,}\b/g;

/**
 * Keys and tokens by their own shape, wherever they are (a learner's code, a terminal, Claude's changes): Google
 * (AIza…, AQ.…), OpenAI and Anthropic (sk-…), Hugging Face (hf_…), GitHub (ghp_…, github_pat_…), AWS (AKIA…),
 * Slack (xox…), Stripe (sk_live_…), and JSON web tokens (eyJ….….…).
 */
const TOKENS = [
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\bAQ\.[0-9A-Za-z_-]{30,}/g,
  /\bsk-[0-9A-Za-z_-]{20,}/g,
  /\bhf_[0-9A-Za-z]{30,}/g,
  /\bgh[pousr]_[0-9A-Za-z]{30,}/g,
  /\bgithub_pat_[0-9A-Za-z_]{30,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bxox[abposr]-[0-9A-Za-z-]{10,}/g,
  /\b[rs]k_(?:live|test)_[0-9A-Za-z]{16,}/g,
  /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/g,
];
/**
 * A value given to a name that says it's secret (`HF_TOKEN=…`, `api_key = "…"`, `"key": "…"` in kaggle.json): the
 * value is hidden, the name stays. Only a value that looks like a key (12+ letters and digits, both) counts, so
 * `pad_token = "[PAD]"` or `key=len` in ML code is left alone.
 */
const SECRET_VALUE = /\b((?:[A-Za-z0-9]+[_-]){0,6}(?:api[_-]?key|key|token|secret|passwd|pwd|credentials?|auth)["']?\s*[:=]\s*["']?)([A-Za-z0-9_\-./+=~]{12,})/gi;
const BEARER = /\b(Bearer\s+)[A-Za-z0-9_\-./+=~]{12,}/gi;
/** A user name and password (or token) inside an address: https://user:token@github.com/… */
const URL_CREDENTIALS = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi;
/** A private key, from its BEGIN line to its END line (or the end of the text). */
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;

export const REDACTED = "[redacted]";

/**
 * Files that hold keys and passwords by their job (`.env`, kaggle.json, an SSH key…). Their text never goes to the AI,
 * even when the project's .gitignore doesn't list them: Claude's changes name them without quoting them
 * (observe/snapshot.ts), and the text of a window showing one isn't read (ax.ts).
 */
const SECRET_FILE = /(?:^|\/)(?:\.env(?:\..+)?|\.envrc|\.netrc|\.npmrc|\.pypirc|\.git-credentials|kaggle\.json|secrets?\.(?:toml|ya?ml|json)|credentials?(?:\.json)?|service[-_]?account[^/]*\.json|client_secrets?[^/]*\.json|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|[^/]+\.(?:pem|key|p12|pfx))$/i;

export const isSecretFile = (path: string) => SECRET_FILE.test(path.trim());

/**
 * A window whose title names a secret file (see isSecretFile): VS Code's "● .env — project", Terminal's
 * "project — nano .env — 80×24". A page that only talks about .env files loses its text too: safer that way.
 */
export function showsSecretFile(windowTitle: string | undefined): boolean {
  return (windowTitle ?? "").split(/\s+/).some((w) => isSecretFile(w.replace(/^[●"'([]+|["')\],:;]+$/g, "")));
}

export function redact(text: string): { text: string; count: number } {
  let count = 0;
  const swap = () => {
    count++;
    return REDACTED;
  };
  const lines = text.replace(PRIVATE_KEY, swap).split("\n").map((line) => {
    let out = TOKENS.reduce((s, re) => s.replace(re, swap), line)
      .replace(URL_CREDENTIALS, (_m, scheme: string) => `${scheme}${swap()}@`)
      .replace(BEARER, (_m, lead: string) => `${lead}${swap()}`)
      .replace(SECRET_VALUE, (all, lead: string, value: string) => (/[A-Za-z]/.test(value) && /\d/.test(value) ? `${lead}${swap()}` : all));
    out = out.replace(CARD_LIKE, swap).replace(GROUPED_DIGITS, swap).replace(LONG_DIGITS, swap);
    // Text near a sensitive word: keep the word itself, hide whatever follows it on that line.
    const m = SENSITIVE_WORDS.exec(out);
    if (m) {
      const end = m.index + m[0].length;
      const rest = out.slice(end);
      if (rest.trim().replace(/^[:=\s-]+/, "").length > 0) {
        out = out.slice(0, end) + " " + REDACTED;
        count++;
      }
    }
    return out;
  });
  return { text: lines.join("\n"), count };
}
