// /api/battles — GET: list all battles. POST: generate a new one via Groq.
//
// Persistence: in-memory by default (resets on cold start — fine for an MVP).
// If SUPABASE_URL + SUPABASE_SERVICE_KEY are set as Vercel env vars, every
// battle is also written to a `battles` table there, so nothing is lost
// even across cold starts. No code change needed to upgrade — just add the
// two env vars in the Vercel dashboard.

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const SUPABASE_URL = process.env.SUPABASE_URL || null;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || null;

if (!global.__battles) {
  global.__battles = seed();
}

function seed() {
  return [
    makeBattle(1, "Kael, Storm Knight", "Nyra, Shadow Blade",
      "Kael channels lightning through his blade, lighting the arena white — but Nyra melts into the shadow it casts and strikes from behind. Nyra wins by a narrow margin.",
      "Nyra, Shadow Blade", 41),
    makeBattle(2, "Bramblehide the Iron Boar", "Vex, Clockwork Duelist",
      "Bramblehide charges through three of Vex's clockwork traps like they were paper. Vex barely reroutes a blade in time. Bramblehide wins on raw momentum.",
      "Bramblehide the Iron Boar", 27),
    makeBattle(3, "Sable, Ashfall Ranger", "Torque, the Last Engine",
      "Sable's arrows chip at Torque's plating for two full minutes with no visible effect, until one lands square in an exposed vent. Sable wins by exploiting the one weak point.",
      "Sable, Ashfall Ranger", 63),
  ];
}

function makeBattle(id, fighterA, fighterB, narrative, winner, likes) {
  return {
    id: String(id),
    fighterA, fighterB, narrative, winner,
    likes: likes || 0,
    createdAt: new Date().toISOString(),
    seed: Math.abs(hash(fighterA + fighterB)) % 360, // for a consistent procedural color per battle
  };
}

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) { h = (h << 5) - h + str.charCodeAt(i); h |= 0; }
  return h;
}

async function generateBattleText(fighterA, fighterB) {
  if (!GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY is not set. Add it in Vercel → Project → Settings → Environment Variables.");
  }
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + GROQ_API_KEY },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",
      messages: [
        { role: "system", content: "You write short, punchy 2-3 sentence fictional battle outcomes between two original characters. End by clearly naming exactly one winner. Never reference real copyrighted characters — treat any recognizable names as original characters instead. Respond ONLY with strict JSON: {\"narrative\": string, \"winner\": string} where winner is exactly fighterA or fighterB's name as given." },
        { role: "user", content: `Fighter A: ${fighterA}\nFighter B: ${fighterB}\nWrite the battle outcome.` }
      ],
      max_tokens: 220,
      response_format: { type: "json_object" }
    })
  });
  const data = await res.json();
  const raw = data.choices?.[0]?.message?.content;
  if (!raw) throw new Error("Groq returned no content");
  const parsed = JSON.parse(raw);
  return { narrative: parsed.narrative, winner: parsed.winner };
}

async function persistToSupabase(battle) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) return; // no-op until configured
  try {
    await fetch(SUPABASE_URL + "/rest/v1/battles", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_SERVICE_KEY,
        "Authorization": "Bearer " + SUPABASE_SERVICE_KEY,
        "Prefer": "return=minimal"
      },
      body: JSON.stringify(battle)
    });
  } catch (e) {
    console.error("Supabase persist failed (non-fatal):", e.message);
  }
}

module.exports = async (req, res) => {
  if (req.method === "GET") {
    res.status(200).json({ battles: [...global.__battles].reverse() });
    return;
  }

  if (req.method === "POST") {
    let body = req.body;
    if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
    const fighterA = (body && body.fighterA || "").trim();
    const fighterB = (body && body.fighterB || "").trim();
    if (!fighterA || !fighterB) {
      res.status(400).json({ error: "Both fighterA and fighterB are required." });
      return;
    }
    try {
      const { narrative, winner } = await generateBattleText(fighterA, fighterB);
      const nextId = global.__battles.length + 1;
      const battle = makeBattle(nextId, fighterA, fighterB, narrative, winner || fighterA);
      global.__battles.push(battle);
      await persistToSupabase(battle);
      res.status(200).json({ battle });
    } catch (e) {
      res.status(500).json({ error: "Battle generation failed: " + e.message });
    }
    return;
  }

  res.status(405).json({ error: "Method not allowed" });
};
