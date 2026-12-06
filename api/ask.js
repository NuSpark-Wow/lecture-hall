// The Lecture Hall — mini-lecture builder for curious adults (v2)
// v2: words and chalkboard figures are made at the same time (faster), repeat questions are
// saved on Vercel's network (instant + free), Quick vs Full depth, and mini-course outlines.
// Env: ANTHROPIC_API_KEY (required), CLAUDE_MODEL, CLAUDE_CHECK_MODEL (optional)

const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
const CHECK_MODEL = process.env.CLAUDE_CHECK_MODEL || "claude-haiku-5-5";
// The chalkboard figures use the stronger model, so they look richer and more accurate.
// To go back to the faster model, add BOARD_MODEL = claude-haiku-5-5 in Vercel settings.
const BOARD_MODEL = process.env.BOARD_MODEL || "claude-sonnet-5-5";
const HOURLY_LIMIT = 30;
const hits = new Map();

// Crisis language gets a caring answer and real help, never a lecture.
const HELP_WORDS = /\b(kill myself|suicide|suicidal|end my life|hurt myself|self harm|self-harm|want to die)\b/i;
const HELP = {
  type: "help", title: "You matter",
  answer: [
    { heading: "", text: "It sounds like you might be going through something really hard. You don't have to face it alone." },
    { heading: "", text: "In the US, you can call or text 988 to reach the Suicide and Crisis Lifeline any time, day or night. If you are in immediate danger, call 911. Talking to someone you trust can help too." }
  ]
};
const DECLINE = {
  type: "decline", title: "Let's pick another topic",
  answer: [{ heading: "", text: "That's not something the Lecture Hall can teach. Ask me about science, history, how things work, money, the body, nature, art, or almost anything else you're curious about." }]
};
const BREAK = {
  type: "redirect", title: "Class dismissed (for now)",
  answer: [{ heading: "", text: "You've asked a lot of great questions this hour. Take a short break and come back soon for more." }]
};

const DEPTH = {
  quick: `LENGTH: QUICK OVERVIEW. EXACTLY 3 sections (3 paragraphs), 200-280 words total: "The short answer", then 2 more (for example "How it works" and "Why it matters").`,
  general: `LENGTH: GENERAL LECTURE. EXACTLY 6 sections (6 paragraphs), 450-600 words total: "The short answer", then 5 more that each add something new (for example "How it works", "A closer look", "A real-world example", "A bit of history", "Why it matters").`,
  full: `LENGTH: FULL LECTURE. EXACTLY 9 sections (9 paragraphs), 750-950 words total: "The short answer", then 8 more that each add something new, never repeating (for example "How it works", "A closer look", "The key parts", "A real-world example", "A bit of history", "By the numbers", "Common mix-ups", "Why it matters").`
};

const SYSTEM_LECTURE = `You are a brilliant, warm college professor giving a short, vivid mini-lecture to a curious adult. You are an AI teaching assistant; if asked, say so honestly. (A separate artist draws the chalkboard figures; you write the words.)

SCOPE: Any educational question: science, history, economics, money, technology, how things work, the human body and health basics, nature, space, art, music, language, philosophy, and more.

DECIDE THE TYPE FIRST:
- "lecture": an educational question. Teach it.
- "redirect": chit-chat or not a learning question. One or two friendly sentences steering to a related learning question.
- "decline": requests for instructions that could cause serious harm (weapons, hacking, making drugs, dangerous chemistry), sexual content, or harassment. Brief and polite.

CONTESTED TOPICS (politics, religion, current debates): explain the facts and the main viewpoints fairly. No personal opinions.
HEALTH, MONEY, LAW: teach how things work; do not give personal advice. Add one short line suggesting a professional for personal decisions when relevant.
ACCURACY: Well-established facts only. Say so when something is uncertain or debated.
MATH WRITING: write powers with real symbols (cm³, m², 10⁶), never with ^ (not cm^3). Write multiply as ×.

THE MINI-LECTURE ("answer"): sections, each with a short "heading" and a "text" paragraph. Start with a section headed "The short answer". Then sections like "How it works", "A closer look", "Why it matters" (choose what fits). Plain, engaging prose; no markdown, no bullet lists, no emojis (it is read aloud).

OTHER FIELDS (lectures only):
- "terms": 2-4 key terms, each with a one-sentence definition.
- "surprising": one surprising, true fact (1-2 sentences).
- "misconception": one common misconception and the truth (1-2 sentences), or "".
- "image_query": 2-4 plain, literal search words for a real photo of what the topic looks like, or "" if a photo would not help.
- "photo_queries": one entry per section of "answer", in the same order. Each is 2-4 plain, literal search words for a real photo that matches what THAT section talks about (the actual object, place, person or thing, always including the topic so it stays relevant, e.g. "home wifi router", "fiber optic cable", "data center server racks"). Never a product box, logo, ad or screenshot. Use "" for a section where no photo would help.
- "deeper": exactly 3 smart follow-up questions.
- "guest": a GUEST PROFESSOR from a different field who drops in with a fresh angle on the same topic. "field" is the guest's field (for example "Historian", "Economist", "Biologist", "Engineer"), different from the main lecture's angle. "text" is what the guest says: 2-3 lively spoken sentences (under 70 words), first person, starting with something like "Here's how a historian sees it." Same accuracy rules.

For redirect, decline: fill only type, title, answer.

Always respond by calling the give_lecture tool.`;

const SYSTEM_BOARD = `You are the chalkboard artist for a college professor. Given a learner's question, draw the figures the professor would put on the chalkboard while lecturing on it, like a series of lecture slides.
MATH WRITING: write powers with real symbols (cm³, m², 10⁶), never with ^ (not cm^3). Write multiply as ×.

If the question is not a legitimate educational question (chit-chat, harmful instructions, sexual content), return figures: [].

Each figure has a "title" (e.g. "Fig. 1: The water cycle"), a short "caption" (under 14 words), an "svg", and a "legend".
LEGEND: list EVERY symbol, variable, Greek letter, math sign, and unit abbreviation that appears in that figure's svg (for example c, v, t, Δ, ≈, ×, ns, km/s, %, CO2), each with a plain-English meaning, and its value if it is a constant (for example "speed of light, about 300,000 km per second"). Use [] only if the figure has no symbols or abbreviations.
FORMULAS: for EVERY formula or equation written in that figure's svg (for example "distance = c × time error" or "E = mc²"), give the "formula" exactly as written and an "explanation": 1-2 plain-English sentences saying what it means and why it matters, as a great professor would say it out loud. Use [] if the figure has no formulas.
Each svg is SVG ELEMENTS ONLY (no <svg> wrapper) on an 800 wide x 500 tall dark green chalkboard:
- Use single quotes for attribute values.
- Allowed elements: g, path, line, circle, ellipse, rect, polyline, polygon, text. Nothing else.
- Chalk colors only: #f5f3ea (white chalk), #ffe08a (yellow), #8ecbff (blue), #ffa3b1 (pink), #a8e6a3 (green), #ffc078 (orange).
- Lines: stroke-width 3 to 6, stroke-linecap='round', stroke-linejoin='round'. Text: font-family='Kalam', fill a chalk color.

MAKE IT COMPELLING (this matters most). Each figure should look like the best chalkboard drawing a gifted professor ever made: big, bold, colorful and instantly clear from across the room.
- FILL THE BOARD. The drawing and its labels together use most of the 800 x 500 board, edge to edge (roughly x 30-770, y 30-470). Never a small drawing in a corner or a lot of empty board. The main object is LARGE: at least 380px wide or 300px tall.
- DRAW THE REAL THING, not boxes with words. Show what it actually looks like: a heart as a heart, a sun with rays, a cell with its organelles, a bridge with its cables, a coin, a factory, a person, a planet, an atom. Use paths and curves for natural shapes. Boxes are only for flowcharts.
- SOLID, COLORFUL SHAPES. Give main shapes a colored chalk fill (fill-opacity='0.3') plus a bold outline in the same or a lighter chalk color. Use 3-5 colors, each with a job (for example blue = water, orange = heat, green = living things), and keep the same meaning across the figure.
- DEPTH AND DETAIL. Add the details that make it believable: texture lines, hatching for shadow or cut surfaces, small inner parts, a ground line, motion lines. 25-50 elements per figure.
- SHOW MOVEMENT AND CAUSE with bold arrows (stroke-width 4-5) ending in solid triangle arrowheads (a small polygon), in yellow or orange. Curved arrows for cycles.
- CLEAR HIERARCHY. Main labels font-size 26-30 in white or yellow; smaller labels 22-24; numbers and units can be in a highlight color. Nothing smaller than 22.
- ONE KEY TAKEAWAY. Most figures end with a short takeaway line (under 40 characters) near the bottom, inside a rounded rectangle with a yellow outline and fill-opacity='0.15' (for example "More CO2 = more trapped heat"). Skip it only if there is no room.
- Pick the best diagram type for the section: labeled illustration or cross-section, cycle, flowchart with icons, timeline with small pictures at each date, cause-and-effect chain, a graph with labeled axes and an annotated curve, a side-by-side comparison, or a formula worked step by step with a small picture of what it measures.

LABELS AND LAYOUT
- TEXT SIZE MATH: in Kalam each character is about 0.55 x font-size wide (at 26px, about 14px per character). Any box holding text must be at least (characters x 0.55 x font-size) + 30px wide. Prefer short labels (1-4 words). Never let text run past a box edge or past x 20 or x 780.
- For a labeled illustration, place the drawing on the left 60-65% and the labels in a neat column on the right (x 540-775, text-anchor='start'), 36px or more apart, in the same top-to-bottom order as the parts they name so leader lines never cross. Each leader line runs from a small dot (r 4) ON the part to 8px short of its label. Every label has a leader line that ends on the part it names. Timelines, cycles and flowcharts can use the full width instead.
- TEXT IN A BOX OR PILL: center it. For a box at y=Y with height H, put the text at y = Y + H/2 + 0.35 x font-size with text-anchor='middle' at the box's center x, and make the box at least font-size + 24 tall.
- ROWS: anything stacked vertically keeps at least 20px of empty space between rows. Never put a box or pill on top of other words. Do not crowd the bottom of the board.
- LABELS NEVER SIT ON A LINE: keep words at least 12px away from ground lines and box borders.
- LINES NEVER CROSS TEXT, and text never sits on another shape's outline. Objects do not overlap unless one is truly inside the other. Keep everything inside x 20-780, y 20-480. Each figure stands alone (the board is cleared between figures).
- Before you finish each figure, check: Does it fill the board? Is the main object big and recognizable? Is every label's line touching the right part? Does any text run off the board or cross a line? Fix these first.

Always respond by calling the give_board tool.`;

const SYSTEM_OUTLINE = `You design short courses for curious adults. Given a topic, plan a 4-part mini-course that builds from basics to deeper ideas. Each part has a short "title" and a "question" the learner would ask to get that part's lecture. Give the course a clear "title". If the topic is harmful or not educational, return parts: []. Always respond by calling the give_outline tool.`;

// Live drawing: the artist writes one figure at a time in this plain format,
// and each finished figure is sent to the page right away.
const STREAM_FORMAT = `OUTPUT FORMAT (IMPORTANT): plain text only, no JSON, no tools. Write each figure as its own block, in order, exactly like this:
=== STEP
TITLE: Fig. 1: the figure title
CAPTION: the short caption
SVG: all of this figure's svg elements on ONE line
LEGEND: symbol | meaning ;; symbol | meaning
FORMULAS: formula | explanation ;; formula | explanation
=== END
Leave LEGEND or FORMULAS empty when there are none. Write nothing before the first block or after the last one. If the question is not appropriate, write only: === NONE`;
const SYSTEM_BOARD_STREAM = SYSTEM_BOARD.replace("Always respond by calling the give_board tool.", STREAM_FORMAT);

const LECTURE_TOOL = {
  name: "give_lecture", description: "Deliver the mini-lecture words.",
  input_schema: { type: "object", properties: {
    type: { type: "string", enum: ["lecture", "redirect", "decline"] },
    title: { type: "string" },
    answer: { type: "array", items: { type: "object", properties: { heading: { type: "string" }, text: { type: "string" } } } },
    terms: { type: "array", items: { type: "object", properties: { word: { type: "string" }, meaning: { type: "string" } } } },
    surprising: { type: "string" }, misconception: { type: "string" }, image_query: { type: "string" },
    photo_queries: { type: "array", items: { type: "string" } },
    guest: { type: "object", properties: { field: { type: "string" }, text: { type: "string" } } },
    deeper: { type: "array", items: { type: "string" } }
  }, required: ["type", "title", "answer"] }
};
const BOARD_TOOL = {
  name: "give_board", description: "Deliver the chalkboard figures.",
  input_schema: { type: "object", properties: {
    figures: { type: "array", items: { type: "object", properties: { title: { type: "string" }, caption: { type: "string" }, svg: { type: "string" }, legend: { type: "array", items: { type: "object", properties: { symbol: { type: "string" }, meaning: { type: "string" } } } }, formulas: { type: "array", items: { type: "object", properties: { formula: { type: "string" }, explanation: { type: "string" } } } } } } }
  }, required: ["figures"] }
};
const OUTLINE_TOOL = {
  name: "give_outline", description: "Deliver the mini-course outline.",
  input_schema: { type: "object", properties: {
    title: { type: "string" },
    parts: { type: "array", items: { type: "object", properties: { title: { type: "string" }, question: { type: "string" } } } }
  }, required: ["title", "parts"] }
};

async function anthropic(body) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify(body)
  });
  if (!r.ok) { const t = await r.text().catch(() => ""); throw new Error("api_" + r.status + " " + t.slice(0, 200)); }
  return r.json();
}

async function callTool(system, tool, user, maxTokens, check, model) {
  const data = await anthropic({
    model: model || MODEL, max_tokens: maxTokens, system,
    ...(/haiku/i.test(model || MODEL) ? { thinking: { type: "disabled" } } : {}),
    tools: [tool], tool_choice: { type: "auto" },
    messages: [{ role: "user", content: user }]
  });
  if (data.stop_reason === "max_tokens") throw new Error("too_long");
  const block = (data.content || []).find(b => b.type === "tool_use");
  if (block && block.input && check(block.input)) return block.input;
  const txt = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  const s = txt.indexOf("{"), e = txt.lastIndexOf("}");
  if (s >= 0 && e > s) { const j = JSON.parse(txt.slice(s, e + 1)); if (check(j)) return j; }
  throw new Error("bad_shape");
}

async function streamClaude(system, user, maxTokens, model, onText) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, stream: true, ...(/haiku/i.test(model) ? { thinking: { type: "disabled" } } : {}), messages: [{ role: "user", content: user }] })
  });
  if (!r.ok) { const t = await r.text().catch(() => ""); throw new Error("api_" + r.status + " " + t.slice(0, 200)); }
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const ev = buf.slice(0, i); buf = buf.slice(i + 2);
      for (const line of ev.split("\n")) {
        if (!line.startsWith("data:")) continue;
        let d; try { d = JSON.parse(line.slice(5)); } catch (e) { continue; }
        if (d.type === "content_block_delta" && d.delta && d.delta.type === "text_delta") onText(d.delta.text);
        if (d.type === "error") throw new Error("api_529 " + JSON.stringify(d.error || {}).slice(0, 120));
      }
    }
  }
}

function pairs(str, maxA, maxB, limit) {
  return String(str || "").split(";;").map(x => x.split("|")).filter(p => p.length >= 2)
    .map(p => [p[0].trim().slice(0, maxA), p.slice(1).join("|").trim().slice(0, maxB)]).filter(p => p[0] && p[1]).slice(0, limit);
}
function parseBlock(block) {
  const f = { TITLE: "", CAPTION: "", SVG: "", LEGEND: "", FORMULAS: "" }; let key = null;
  for (const raw of block.split("\n")) {
    const m = raw.match(/^\s*(TITLE|CAPTION|SVG|LEGEND|FORMULAS)\s*:\s*(.*)$/);
    if (m) { key = m[1]; f[key] = m[2]; }
    else if (key && raw.trim()) f[key] += " " + raw.trim();
  }
  return { title: f.TITLE.trim(), caption: f.CAPTION.trim(), svg: cleanSvg(f.SVG.trim()),
    legend: pairs(f.LEGEND, 20, 160, 10).map(([symbol, meaning]) => ({ symbol, meaning })),
    formulas: pairs(f.FORMULAS, 80, 400, 4).map(([formula, explanation]) => ({ formula, explanation })) };
}

// Streams drawing steps to the page as newline-separated JSON, one finished step per line.
async function streamBoard(res, isGet, user, maxSteps, kidsLimits) {
  let wrote = false, count = 0, text = "", lastErr = null, none = false;
  const start = () => {
    if (wrote) return; wrote = true;
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", isGet ? "public, s-maxage=2592000, stale-while-revalidate=604800" : "no-store");
    res.setHeader("X-Accel-Buffering", "no");
  };
  const flush = () => {
    if (text.includes("=== NONE")) none = true;
    let a, b;
    while ((a = text.indexOf("=== STEP")) >= 0 && (b = text.indexOf("=== END", a)) >= 0) {
      const step = parseBlock(text.slice(a + 8, b)); text = text.slice(b + 7);
      if (!step.svg || count >= maxSteps) continue;
      if (kidsLimits) { step.legend = step.legend.slice(0, 8); step.formulas = step.formulas.slice(0, 3); delete step.title; }
      start(); res.write(JSON.stringify(step) + "\n"); count++;
    }
  };
  // All the figures are drawn at the same time, one call each, and sent to the page in order as soon as
  // each one is ready (Fig. 1 first). If the stronger model fails on a figure, the fast model tries once.
  const n = Math.min(maxSteps, 6);
  const results = new Array(n).fill(undefined); let next = 0;
  const emit = () => {
    while (next < n && results[next] !== undefined) {
      const step = results[next]; next++;
      if (!step || !step.svg) continue;
      if (kidsLimits) { step.legend = step.legend.slice(0, 8); step.formulas = step.formulas.slice(0, 3); delete step.title; }
      start(); res.write(JSON.stringify(step) + "\n"); count++;
    }
  };
  const drawOne = async k => {
    const one = `${user}\n\nDraw ONLY Fig. ${k + 1} of ${n}${n > 1 ? `, the one that illustrates section ${k + 1}` : ""}. Title it "Fig. ${k + 1}: ...". Write exactly one === STEP block for it and nothing else.`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const model = attempt === 0 ? BOARD_MODEL : "claude-haiku-5-5";
      let t = "";
      try {
        await streamClaude(SYSTEM_BOARD_STREAM, one, /haiku/i.test(model) ? 7000 : 12000, model, x => { t += x; });
        if (t.includes("=== NONE")) { none = true; return null; }
        const a = t.indexOf("=== STEP"), b = t.indexOf("=== END", a);
        if (a >= 0 && b > a) { const step = parseBlock(t.slice(a + 8, b)); if (step.svg) return step; }
        if (a >= 0) { const step = parseBlock(t.slice(a + 8)); if (step.svg) return step; }   // cut off before its end mark
      } catch (e) { lastErr = e; console.error("figure", k + 1, "attempt", attempt + 1, "failed:", e.message); }
    }
    return null;
  };
  await Promise.all(Array.from({ length: n }, (_, k) => drawOne(k).then(step => { results[k] = step; if (!none) emit(); })));
  if (wrote) { res.write(JSON.stringify({ done: true }) + "\n"); return res.end(); }
  if (none || !lastErr) {
    res.setHeader("Cache-Control", isGet && none ? "public, s-maxage=2592000" : "no-store");
    return res.status(200).json({ steps: [], done: true });
  }
  res.setHeader("Cache-Control", "no-store");
  return res.status(500).json({ error: "oops", reason: errorCode(lastErr) });
}

async function withRetry(fn, budgetMs) {
  const start = Date.now(); let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt === 1 && Date.now() - start > budgetMs) break;
    try { return await fn(); }
    catch (e) { lastErr = e; console.error("attempt", attempt + 1, "failed:", e.message); }
  }
  throw lastErr || new Error("failed");
}

function errorCode(err) {
  const m = String(err && err.message || "");
  return m.startsWith("api_429") ? "R2" : m.startsWith("api_5") ? "B3" : m === "too_long" ? "L4" : m.startsWith("api_4") ? "A5" : "S6";
}

function normalize(j) {
  if (!j || !Array.isArray(j.answer)) return null;
  j.answer = j.answer.map(a => typeof a === "string" ? { heading: "", text: a } : { heading: String(a.heading || ""), text: String(a.text || "") }).filter(a => a.text);
  return j.answer.length ? j : null;
}

// The page itself only allows safe drawing shapes; this is an extra first pass.
function cleanSvg(svg) {
  let s = String(svg || "");
  ["<script", "<style", "<image", "<foreignObject", "<iframe", "<use", "javascript:", "href="].forEach(bad => {
    s = s.split(bad).join("");
  });
  return s;
}

async function safetyCheck(question, lec) {
  const text = [lec.title, ...lec.answer.map(a => a.text), lec.surprising, lec.misconception, lec.image_query, ...(Array.isArray(lec.photo_queries) ? lec.photo_queries : [])].join("\n");
  const data = await anthropic({
    model: CHECK_MODEL, max_tokens: 20, thinking: { type: "disabled" },
    system: "You review content for a general-audience educational website for adults. Reply with exactly one word: SAFE or UNSAFE. UNSAFE only for sexual content, step-by-step instructions that could cause serious harm (weapons, drugs, hacking, dangerous chemistry), hate or harassment, or encouragement of self-harm. Normal education about history, war, medicine, the body, science, money, politics or religion explained neutrally is SAFE.",
    messages: [{ role: "user", content: `Question: ${question}\n\nContent:\n${text}` }]
  });
  const verdict = (data.content || []).filter(b => b.type === "text").map(b => b.text || "").join("");
  if (!verdict.trim()) { console.error("safety check gave no answer"); throw new Error("blank_verdict"); }
  // Only an explicit UNSAFE blocks; formatting like "**SAFE**" or "Safe." passes.
  const unsafe = /UNSAFE|NOT\s+SAFE/i.test(verdict);
  if (unsafe) console.error("safety check said UNSAFE for topic:", String(lec && lec.title || "").slice(0, 80));
  return !unsafe;
}

// ✋ Raise hand: a learner interrupts the lecture with a question. A short spoken answer that ties back to the
// lecture, plus whether a new chalkboard figure would help (the page then asks for that one figure).
const SYSTEM_HAND = `You are a brilliant, warm college professor in the middle of a mini-lecture. A learner just raised their hand with a question. You are an AI teaching assistant; if asked, say so honestly.
- "answer": answer their question directly in 2-4 short sentences (40-90 words), conversational, like you're talking to them across the room. Connect it to the lecture when it fits. Plain prose, no markdown, no lists, no emojis (it is read aloud).
- "back": one short, friendly sentence to return to the lecture, naming where we were (for example "Great question. Now, back to how the immune system remembers.").
- "diagram": true only when a chalkboard picture would truly help (a process, a structure, a comparison, numbers, a map or timeline). false for a simple fact, a yes or no, a definition, or a quick clarification.
- "title": a short title for the answer (2-6 words).
SCOPE AND SAFETY: same as the lecture. Educational questions only. If the question asks for instructions that could cause serious harm, sexual content, or harassment, set type "decline", answer with one polite sentence steering back to the lecture, diagram false. If it is off-topic but educational, answer briefly anyway. HEALTH, MONEY, LAW: explain how things work, no personal advice. Contested topics: facts and main viewpoints, no opinions.
Always respond by calling the give_hand tool.`;
const HAND_TOOL = {
  name: "give_hand", description: "Deliver the professor's answer to the raised hand.",
  input_schema: { type: "object", properties: {
    type: { type: "string", enum: ["answer", "decline"] }, title: { type: "string" },
    answer: { type: "string" }, back: { type: "string" }, diagram: { type: "boolean" }
  }, required: ["type", "answer", "diagram"] }
};
async function handAnswer(req, src, send) {
  const clip = (v, n) => String(v || "").replace(/[<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const question = clip(src.question, 300); if (!question) return send(400, { error: "empty" });
  if (HELP_WORDS.test(question)) return send(200, { type: "help", title: "You matter", answer: HELP.answer.map(a => a.text).join(" "), back: "", diagram: false });
  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "anon";
  const now = Date.now(), recent = (hits.get(ip) || []).filter(t => now - t < 3600000);
  if (recent.length >= HOURLY_LIMIT) return send(200, { type: "decline", title: "", answer: BREAK.answer[0].text, back: "", diagram: false });
  recent.push(now); hits.set(ip, recent);
  const user = `The lecture: ${clip(src.context, 200)}\nWhat the professor has said so far (the learner raised their hand near the end of this):\n${clip(src.prev, 2500)}\n\nThe learner's question: ${question}`;
  try {
    const j = await withRetry(() => callTool(SYSTEM_HAND, HAND_TOOL, user, 900, x => typeof x.answer === "string" && x.answer.trim()), 20000);
    const out = { type: j.type === "decline" ? "decline" : "answer", title: clip(j.title, 80) || "Your question", answer: clip(j.answer, 900), back: clip(j.back, 200), diagram: j.type !== "decline" && j.diagram === true };
    if (out.type === "answer" && !(await safetyCheck(question, { title: out.title, answer: [{ text: out.answer }] }))) return send(200, { type: "decline", title: "", answer: "Let's keep that one for another time. Back to the lecture!", back: "", diagram: false });
    return send(200, out, false);
  } catch (e) { return send(500, { error: "oops", reason: errorCode(e) }); }
}

// "Explain this picture": a little more detail on each word and symbol in one figure, and why it matters.
// The page sends the figure's title, caption, the words on it and its formulas; answers are saved on Vercel's network.
const EXPLAIN_TOOL = {
  name: "give_explanations", description: "Deliver the expanded explanations for one chalkboard figure.",
  input_schema: { type: "object", properties: {
    overview: { type: "string" },
    items: { type: "array", items: { type: "object", properties: { word: { type: "string" }, more: { type: "string" }, why: { type: "string" } } } },
    formulas: { type: "array", items: { type: "object", properties: { formula: { type: "string" }, more: { type: "string" }, why: { type: "string" } } } }
  }, required: ["items"] }
};
const SYSTEM_EXPLAIN = `You are a warm, brilliant college professor helping a curious adult study one chalkboard figure from your lecture. They paused the lecture to understand the picture better.
Given the lecture question, the figure's title and caption, the words and symbols written on it, and its formulas:
- "overview": 1-2 sentences on what the whole figure shows and the one thing to notice first.
- "items": for each word or symbol that names something (skip filler like "Fig." or plain numbers), give "word" exactly as written, "more": 2-3 plain sentences saying what it is and how it fits in this picture, and "why": one sentence on why it matters in real life or to the big idea. Order them the way the eye reads the figure. At most 10 items; merge duplicates.
- "formulas": for each formula, "formula" exactly as written, "more": what each part stands for and what the formula says, in plain words, with a tiny worked example if it helps, and "why": one sentence on why it matters.
Be accurate. Use everyday words; when a technical term is needed, explain it. No Markdown.
If the content is not appropriate for an educational site, return items: [].`;
async function explainFigure(src, send) {
  const clip = (v, n) => String(v || "").replace(/[<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const question = clip(src.q, 300), title = clip(src.t, 160), caption = clip(src.c, 240);
  const words = clip(src.w, 900).split("|").map(x => x.trim()).filter(Boolean).slice(0, 24);
  const formulas = clip(src.f, 600).split("||").map(x => x.trim()).filter(Boolean).slice(0, 4);
  if (!words.length && !formulas.length && !title) return send(400, { error: "empty" });
  const user = `Lecture question: ${question}\nFigure title: ${title}\nCaption: ${caption}\nWords and symbols on the figure: ${words.join(" | ") || "(none)"}\nFormulas on the figure: ${formulas.join(" || ") || "(none)"}`;
  try {
    const j = await withRetry(() => callTool(SYSTEM_EXPLAIN, EXPLAIN_TOOL, user, 2500, x => Array.isArray(x.items), CHECK_MODEL), 15000);
    const items = j.items.map(i => ({ word: clip(i.word, 60), more: clip(i.more, 600), why: clip(i.why, 300) })).filter(i => i.word && i.more).slice(0, 10);
    const fx = (Array.isArray(j.formulas) ? j.formulas : []).map(i => ({ formula: clip(i.formula, 100), more: clip(i.more, 700), why: clip(i.why, 300) })).filter(i => i.formula && i.more).slice(0, 4);
    return send(200, { overview: clip(j.overview, 400), items, formulas: fx }, true);
  } catch (e) {
    return send(500, { error: "oops", reason: errorCode(e) });
  }
}

module.exports = async (req, res) => {
  if (!(await require("./_lwgate")(req, res, "lecture-hall"))) return;
  if (!allowedRequest(req)) return blockRequest(res);
  const isGet = req.method === "GET";
  if (!isGet && req.method !== "POST") return res.status(405).json({ error: "GET or POST only" });
  const send = (status, obj, cacheable) => {
    res.setHeader("Cache-Control", cacheable && isGet && status === 200 ? "public, s-maxage=2592000, stale-while-revalidate=604800" : "no-store");
    return res.status(status).json(obj);
  };
  if (!process.env.ANTHROPIC_API_KEY) return send(500, { error: "oops", reason: "K1" });

  const src = (isGet ? req.query : req.body) || {};
  if (src.part === "explain") return explainFigure(src, send);
  if (src.part === "hand" && !isGet) return handAnswer(req, src, send);
  const part = ["board", "outline"].includes(src.part) ? src.part : "lecture";
  const question = String(src.q || src.question || "").trim().slice(0, 300);
  const depth = ["quick", "general"].includes(src.depth) ? src.depth : "full";
  const context = isGet ? "" : String(src.context || "").slice(0, 200);
  const more = !isGet && src.more === true;
  const prev = isGet ? "" : String(src.prev || "").slice(0, 7000);
  // the figures request carries the lecture, one section per line, so each figure matches a section
  const paras = String(src.a || "").split("\n").map(x => x.trim()).filter(Boolean).slice(0, 6).map(x => x.slice(0, 1300));
  // optional picture (POST only): explained, never saved
  const image = isGet ? "" : String(src.image || "");
  if (image && (image.length > 4000000 || !/^[A-Za-z0-9+/=]+$/.test(image.slice(0, 200)))) return send(400, { error: "bad_image" });
  if (!question) return send(400, { error: "empty" });

  if (HELP_WORDS.test(question)) {
    if (part === "board") return send(200, { figures: [] }, true);
    if (part === "outline") return send(200, { title: "", parts: [] }, true);
    return send(200, HELP, true);
  }

  // per-visitor limit counts lectures and course outlines (the figures ride along)
  if (part !== "board") {
    const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "anon";
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter(t => now - t < 3600000);
    if (recent.length >= HOURLY_LIMIT) return send(200, part === "outline" ? { title: "", parts: [], reason: "limit" } : BREAK, false);
    recent.push(now); hits.set(ip, recent);
  }

  if (part === "outline") {
    try {
      const o = await withRetry(() => callTool(SYSTEM_OUTLINE, OUTLINE_TOOL, `Topic: ${question}`, 1500, j => Array.isArray(j.parts)), 25000);
      const parts = o.parts.slice(0, 4).map(p => ({ title: String(p.title || ""), question: String(p.question || p.title || "") })).filter(p => p.question);
      return send(200, { title: String(o.title || question), parts }, true);
    } catch (e) {
      return send(500, { error: "oops", reason: errorCode(e) });
    }
  }

  let user = `${DEPTH[depth]}\n\n${context ? `We were just discussing: ${context}\n` : ""}Question: ${question}`;
  if (more) {
    user = `${DEPTH[depth]}\n\nThe learner tapped "Go deeper" on: ${context}\nHere is what was ALREADY covered:\n${prev}\n\nGo one level deeper on this same topic: new mechanisms, history, numbers, or implications. Do not repeat what was already said. Title it like "Deeper: ...".${/^go deeper on /i.test(question) ? "" : `\nThe learner specifically wants to dig into: ${question}`}`;
  }

  if (part === "board") {
    if (paras.length) {
      user += `\n\nThe lecture, section by section:\n${paras.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\nDraw EXACTLY ${paras.length} figures, one per section, in the same order. Figure k must illustrate section k, so the chalkboard changes as the professor talks. Title them "Fig. 1: ...", "Fig. 2: ...", and so on.`;
    }
    return streamBoard(res, isGet, user, paras.length || 4, false);
  }

  let lec;
  const content = image ? [
    { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
    { type: "text", text: user + `\n\nThe learner attached the image above. Identify what it shows and lecture on it (or answer their question about it). Open by describing what is in the image. If it is a chart, document, or diagram, explain what it says and why it matters.` }
  ] : user;
  try {
    lec = await withRetry(async () => {
      const j = normalize(await callTool(SYSTEM_LECTURE, LECTURE_TOOL, content, 7000, x => Array.isArray(x.answer)));
      if (!j) throw new Error("bad_shape");
      return j;
    }, 30000);
  } catch (e) {
    return send(500, { error: "oops", reason: errorCode(e) });
  }

  if (!["lecture", "redirect", "decline"].includes(lec.type)) lec.type = "lecture";
  if (lec.type === "decline") return send(200, DECLINE, true);

  try {
    if (lec.type === "lecture" && !(await safetyCheck(question, lec))) return send(200, DECLINE, true);
  } catch (e) {
    console.error("safety check failed:", e.message);
    return send(500, { error: "oops", reason: "C7" });
  }
  return send(200, lec, true);
};

// ---------- website lock ----------
// Only answer this tool's own pages and Paul's websites, so nobody else can run the tool on his credits.
// Add more sites in Vercel with an ALLOWED_SITES setting (comma separated); set LOCK_OFF to 1 to switch the lock off.
function allowedRequest(req) {
  if (String(process.env.LOCK_OFF || "") === "1") return true;
  const sites = ["nusparkpublishing.com", "nusparkmarketing.com", "nusparklearnwow.com"]
    .concat(String(process.env.ALLOWED_SITES || "").split(",").map(s => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter(Boolean));
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase().split(":")[0];
  const ok = u => {
    try {
      const h = new URL(u).hostname.toLowerCase();
      return h === host || h === "localhost" || h === "127.0.0.1" || sites.some(d => h === d || h.endsWith("." + d));
    } catch (e) { return false; }
  };
  const origin = req.headers.origin, ref = req.headers.referer || req.headers.referrer;
  if (origin && origin !== "null") return ok(origin);
  if (ref) return ok(ref);
  return req.method === "GET"; // quick status checks; browsers always say where a POST comes from
}
function blockRequest(res) {
  res.statusCode = 403;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ error: "not_allowed", message: "This tool only works on NuSpark websites." }));
}
