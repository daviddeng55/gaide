import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { test } from "node:test";
import { z } from "zod";
import { looksLikeApiKey } from "../keychain.ts";
import { AiClient, parseAnswer, type AiTiming } from "./client.ts";
import { toGeminiSchema } from "./gemini-schema.ts";
import { fallbackOrder } from "../../main/ai.ts";
import { AiError, GeminiProvider, MockProvider, quotaWords, type ChatRequest } from "./provider.ts";
import { redact } from "./redact.ts";

type Handler = (req: IncomingMessage & { body: string }, res: ServerResponse) => void;

/** A local stand-in for Gemini. */
async function fakeServer(handler: Handler) {
  const seen: { url: string; headers: IncomingMessage["headers"]; body: string }[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      seen.push({ url: req.url ?? "", headers: req.headers, body });
      handler(Object.assign(req, { body }), res);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return { url, seen, close: () => server.close() };
}

/** Gemini's streaming format: Server-Sent Events, one JSON per `data:` line. */
const sse = (res: ServerResponse, pieces: string[], finish = "STOP") => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  pieces.forEach((text, i) =>
    res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, ...(i === pieces.length - 1 ? { finishReason: finish } : {}) }] })}\n\n`),
  );
  res.end();
};

const KEY = "AIzaTEST_key_1234567890abcdef";
const req = (extra: Partial<ChatRequest> = {}): ChatRequest => ({
  model: "gemini-3.5-flash-lite",
  messages: [
    { role: "system", content: "Be brief." },
    { role: "user", content: "My card is 4111 1111 1111 1111. What is git?" },
  ],
  ...extra,
});

test("Gemini: key in the header (never the URL), least thinking, system prompt, redacted text, JSON schema", async () => {
  const s = await fakeServer((_r, res) => sse(res, ["Git ", "saves ", "history."]));
  try {
    const pieces: string[] = [];
    const text = await new GeminiProvider(KEY, s.url).stream(req({ schema: { type: "object" } }), (p) => void pieces.push(p));
    assert.equal(text, "Git saves history.");
    assert.deepEqual(pieces, ["Git ", "saves ", "history."]);
    const sent = s.seen[0];
    assert.match(sent.url, /\/models\/gemini-3\.5-flash-lite:streamGenerateContent\?alt=sse$/);
    assert.ok(!sent.url.includes(KEY));
    assert.equal(sent.headers["x-goog-api-key"], KEY);
    const body = JSON.parse(sent.body);
    assert.deepEqual(body.systemInstruction, { parts: [{ text: "Be brief." }] });
    assert.ok(!sent.body.includes("4111 1111"), "card number redacted before leaving the Mac");
    assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: "minimal" });
    assert.deepEqual(body.generationConfig.responseJsonSchema, { type: "object" });
  } finally {
    s.close();
  }
});

test("Gemini: errors become clear AiErrors and never contain the key", async () => {
  const reply: { status: number; body: object } = { status: 401, body: { error: { message: `API key ${KEY} not valid` } } };
  const s = await fakeServer((_r, res) => {
    res.writeHead(reply.status, { "content-type": "application/json" });
    res.end(JSON.stringify(reply.body));
  });
  const g = new GeminiProvider(KEY, s.url);
  const fail = async () => {
    try {
      await g.chat(req());
    } catch (e) {
      return e as AiError;
    }
    throw new Error("expected a failure");
  };
  try {
    const bad = await fail();
    assert.equal(bad.code, "bad-key");
    assert.ok(!bad.message.includes(KEY));
    Object.assign(reply, { status: 429, body: { error: { message: "quota", details: [{ retryDelay: "17s" }] } } });
    const limited = await fail();
    assert.equal(limited.code, "rate-limited");
    assert.equal(limited.retryAfterMs, 17_000);
    const violation = (quotaId: string, quotaValue: string) =>
      JSON.stringify({ error: { message: "You exceeded your current quota…", details: [{ violations: [{ quotaId, quotaValue, quotaDimensions: { model: "gemini-3.5-flash" } }] }] } });
    Object.assign(reply, { status: 429, body: JSON.parse(violation("GenerateRequestsPerDayPerProjectPerModel-FreeTier", "20")) });
    assert.match((await fail()).message, /used up its free requests for today on gemini-3\.5-flash \(20 a day\)/);
    assert.match(quotaWords(violation("GenerateRequestsPerMinutePerProjectPerModel-FreeTier", "5"), "m") ?? "", /limit of 5 requests a minute/);
    assert.match(quotaWords(violation("GenerateRequestsPerDayPerProjectPerModel-FreeTier", "0"), "m") ?? "", /no free use of gemini-3\.5-flash/);
    assert.equal(quotaWords("not json", "m"), null);
    Object.assign(reply, { status: 503, body: { error: { message: "high demand" } } });
    assert.equal((await fail()).code, "busy");
    Object.assign(reply, { status: 404, body: { error: { message: "no such model" } } });
    assert.equal((await fail()).code, "model-missing");
  } finally {
    s.close();
  }
  const offline = (await new GeminiProvider(KEY, "http://127.0.0.1:1").chat(req()).catch((e) => e)) as AiError;
  assert.equal(offline.code, "offline");
});

test("client.stream times the first piece and the whole reply", async () => {
  const s = await fakeServer((_r, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "Hi" }] } }] })}\n\n`);
    setTimeout(() => {
      res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: " there" }] }, finishReason: "STOP" }] })}\n\n`);
      res.end();
    }, 120);
  });
  const timings: AiTiming[] = [];
  try {
    const ai = new AiClient({ provider: () => new GeminiProvider(KEY, s.url), model: () => "m", onTiming: (_l, t) => void timings.push(t) });
    const r = await ai.stream({ label: "test", system: "s", messages: [{ role: "user", content: "hi" }] });
    assert.equal(r.text, "Hi there");
    assert.ok(r.timing.firstPieceMs! < r.timing.totalMs);
    assert.ok(r.timing.totalMs >= 110);
    assert.deepEqual(timings, [r.timing]);
  } finally {
    s.close();
  }
});

test("client.stream retries an overloaded model, but only before anything was shown", async () => {
  let calls = 0;
  const p = new MockProvider();
  p.stream = async () => {
    calls++;
    if (calls < 3) throw new AiError("busy", "overloaded");
    return "ok";
  };
  const waits: number[] = [];
  const ai = new AiClient({ provider: () => p, model: () => "m", sleep: async (ms) => void waits.push(ms) });
  assert.equal((await ai.stream({ label: "t", system: "s", messages: [] })).text, "ok");
  assert.deepEqual(waits, [2000, 5000]);
  calls = 0;
  p.stream = async (_r, onText) => {
    onText("half an ans");
    throw new AiError("busy", "overloaded");
  };
  await assert.rejects(ai.stream({ label: "t", system: "s", messages: [] }), /overloaded/);
});

test("client.json validates, retries once saying what was wrong, then gives a clear error", async () => {
  const Schema = z.object({ title: z.string().min(1), minutes: z.number() });
  const answers = ['```json\n{"title": "", "minutes": 5}\n```', '{"title": "Make a page", "minutes": 5}'];
  const p = new MockProvider(() => answers.shift() ?? "nope");
  const ai = new AiClient({ provider: () => p, model: () => "m" });
  assert.deepEqual(await ai.json({ label: "t", system: "s", prompt: "Plan it", schema: Schema }), { title: "Make a page", minutes: 5 });
  assert.match(p.calls[1].messages[1].content, /rejected because title: /);
  assert.ok(p.calls[0].schema, "the schema is sent to the model");
  await assert.rejects(ai.json({ label: "t", system: "s", prompt: "x", schema: Schema }), (e: AiError) => e.code === "bad-output");
  await assert.rejects(new AiClient({ provider: () => null, model: () => "m" }).json({ label: "t", system: "s", prompt: "x", schema: Schema }), /Settings/);
});

test("client reports a call that failed for good (once, after retries), but not a retried one", async () => {
  const errors: string[] = [];
  let calls = 0;
  const p = new MockProvider();
  p.stream = async () => {
    calls++;
    throw new AiError(calls === 1 ? "busy" : "offline", "no internet");
  };
  const onError = (label: string, code: string, _m: string, provider: string) => void errors.push(`${label}:${code}:${provider}`);
  const ai = new AiClient({ provider: () => p, model: () => "m", sleep: async () => {}, onError });
  await assert.rejects(ai.stream({ label: "hint", system: "s", messages: [] }), /no internet/);
  assert.deepEqual(errors, ["hint:offline:mock"]);
  await assert.rejects(new AiClient({ provider: () => null, model: () => "m", onError }).stream({ label: "ask", system: "s", messages: [] }), /Settings/);
  assert.equal(errors[1], "ask:bad-key:none");
});

test("client.json waits out a per-minute rate limit (Google's wait, or its own), but not a daily one", async () => {
  const Schema = z.object({ ok: z.boolean() });
  let calls = 0;
  const p = new MockProvider();
  p.chat = async () => {
    calls++;
    if (calls === 1) throw new AiError("rate-limited", "limit", 17_000);
    if (calls === 2) throw new AiError("rate-limited", "limit");
    return '{"ok": true}';
  };
  const waits: number[] = [];
  const ai = new AiClient({ provider: () => p, model: () => "m", sleep: async (ms) => void waits.push(ms) });
  assert.deepEqual(await ai.json({ label: "plan-part", system: "s", prompt: "x", schema: Schema }), { ok: true });
  assert.deepEqual(waits, [18_000, 41_000], "Google said 17 s; then the second of its own waits");
  // A limit that asks for hours: no waiting, a clear error now.
  calls = 0;
  waits.length = 0;
  p.chat = async () => {
    calls++;
    throw new AiError("rate-limited", "limit", 3_600_000);
  };
  await assert.rejects(ai.json({ label: "t", system: "s", prompt: "x", schema: Schema }), /limit/);
  assert.deepEqual([calls, waits.length], [1, 0]);
  // Three waits at most.
  calls = 0;
  p.chat = async () => {
    calls++;
    throw new AiError("rate-limited", "limit");
  };
  await assert.rejects(ai.json({ label: "t", system: "s", prompt: "x", schema: Schema }), /limit/);
  assert.equal(calls, 4);
});

test("a model whose daily quota is used up hands the call to the next model, at once (a free key has few calls a day)", async () => {
  const Schema = z.object({ ok: z.boolean() });
  const asked: string[] = [];
  const p = new MockProvider();
  p.chat = async (req) => {
    asked.push(req.model);
    if (req.model === "big") throw new AiError("rate-limited", "used up today", 30_000, "day");
    if (req.model === "lite") throw new AiError("rate-limited", "limit 0", undefined, "none");
    return '{"ok": true}';
  };
  const switches: string[] = [];
  const waits: number[] = [];
  const ai = new AiClient({
    provider: () => p,
    model: () => "big",
    sleep: async (ms) => void waits.push(ms),
    fallbacks: async () => ["lite", "other"],
    onSwitch: (from, to) => void switches.push(`${from}→${to}`),
  });
  assert.deepEqual(await ai.json({ label: "ideas", system: "s", prompt: "x", schema: Schema }), { ok: true });
  assert.deepEqual(asked, ["big", "lite", "other"]);
  assert.deepEqual(switches, ["big→lite", "lite→other"]);
  assert.equal(waits.length, 0, "no waiting on a daily limit");
  // The next call goes straight to the model that works.
  asked.length = 0;
  await ai.json({ label: "plan", system: "s", prompt: "x", schema: Schema });
  assert.deepEqual(asked, ["other"]);
  // With no model left, the clear error comes at once.
  const alone = new AiClient({ provider: () => p, model: () => "big", sleep: async (ms) => void waits.push(ms) });
  await assert.rejects(alone.json({ label: "t", system: "s", prompt: "x", schema: Schema }), /used up today/);
  assert.deepEqual(waits, []);
});

test("fallback models: plain flash and flash-lite the key can use, lite first, newest first", () => {
  const list = ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-3-pro", "gemini-3.5-flash-preview-09", "gemma-3-27b-it"];
  assert.deepEqual(fallbackOrder("gemini-3.5-flash", list), ["gemini-3.5-flash-lite", "gemini-2.5-flash-lite", "gemini-2.5-flash"]);
});

test("parseAnswer explains what's wrong", () => {
  const S = z.object({ a: z.array(z.number()) });
  assert.deepEqual(parseAnswer('{"a":[1]}', S), { data: { a: [1] } });
  assert.deepEqual(parseAnswer("not json", S), { problem: "the reply was not valid JSON" });
  assert.match((parseAnswer('{"a":["x"]}', S) as { problem: string }).problem, /^a\.0:/);
});

test("the Gemini schema keeps list limits only at the top level (Gemini rejects nested ones)", () => {
  const S = z.object({ milestones: z.array(z.object({ steps: z.array(z.string().min(3)).min(3).max(8) })).min(4).max(8) });
  const g = toGeminiSchema(S) as { properties: { milestones: { minItems: number; items: { properties: { steps: Record<string, unknown> } } } } };
  assert.equal(g.properties.milestones.minItems, 4);
  const steps = g.properties.milestones.items.properties.steps;
  assert.equal(steps.minItems, undefined);
  assert.equal((steps.items as Record<string, unknown>).minLength, undefined);
});

test("redaction hides card numbers and what follows 'password', and leaves code alone", () => {
  assert.ok(!redact("card 4111 1111 1111 1111").text.includes("4111"));
  const pw = redact("password: hunter2").text;
  assert.ok(pw.includes("[redacted]") && !pw.includes("hunter2"));
  const code = "const total = items.reduce((a, b) => a + b, 0);";
  assert.equal(redact(code).text, code);
});

test("redaction hides keys and tokens (a learner's .env, code, terminal or Claude's changes), and leaves ML code alone", () => {
  // Made-up values in each provider's shape.
  const secrets = [
    "HF_TOKEN=hf_aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789",
    'OPENAI_API_KEY="sk-proj-Ab12Cd34Ef56Gh78Ij90Kl12Mn34"',
    "export ANTHROPIC_API_KEY=sk-ant-api03-Ab12Cd34Ef56Gh78Ij90",
    "genai.configure(api_key='AIzaSyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q')",
    "git remote add origin https://x-access-token:ghp_Ab12Cd34Ef56Gh78Ij90Kl12Mn34Op56Qr78@github.com/a/b.git",
    'kaggle.json: {"username": "sam", "key": "0123456789abcdef0123456789abcdef"}',
    "AWS_ACCESS_KEY_ID=AKIAABCDEFGHIJKLMNOP",
    "aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY1",
    "curl -H 'Authorization: Bearer abcDEF123456ghiJKL789'",
    "WANDB_API_KEY=0123456789abcdef0123456789abcdef01234567",
  ];
  for (const s of secrets) {
    const out = redact(s).text;
    assert.ok(out.includes("[redacted]"), s);
    assert.ok(!/hf_aBc|sk-proj-Ab|sk-ant-api|AIzaSyA1|ghp_Ab12|0123456789abcdef0123|AKIAABCD|wJalrXUt|abcDEF123456/.test(out), out);
  }
  const key = redact("-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\nQyNTUxOQAAACD\n-----END OPENSSH PRIVATE KEY-----\nnext line").text;
  assert.equal(key, "[redacted]\nnext line");
  const ml = [
    'pad_token = "[PAD]"',
    "tokens = tokenizer(text, max_length=512)",
    "data.sort(key=len)",
    "key = jax.random.PRNGKey(0)",
    "max_tokens = 4096",
    "model = AutoModel.from_pretrained('distilbert-base-uncased')",
    "url = 'http://localhost:3000/api'",
    "git log --oneline 3f2a9c1",
  ];
  for (const line of ml) assert.equal(redact(line).text, line);
});

test("API key shape check (keys are entered by the developer, never stored in files)", () => {
  assert.ok(looksLikeApiKey("AIzaSyA1234567890abcdefghijklmnopqrstu"));
  assert.ok(!looksLikeApiKey('abc"; rm -rf ~'));
  assert.ok(!looksLikeApiKey("short"));
});
