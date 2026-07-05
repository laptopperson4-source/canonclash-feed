// /api/vote — POST { id } — increments the like count for a battle.
const SUPABASE_URL = process.env.SUPABASE_URL || null;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || null;

async function persistLikeToSupabase(id, likes) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) return;
  try {
    await fetch(SUPABASE_URL + "/rest/v1/battles?id=eq." + encodeURIComponent(id), {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_SERVICE_KEY,
        "Authorization": "Bearer " + SUPABASE_SERVICE_KEY,
        "Prefer": "return=minimal"
      },
      body: JSON.stringify({ likes })
    });
  } catch (e) {
    console.error("Supabase like sync failed (non-fatal):", e.message);
  }
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  const id = body && body.id;
  if (!id) { res.status(400).json({ error: "id is required" }); return; }

  if (!global.__battles) { res.status(404).json({ error: "No battles loaded yet" }); return; }
  const battle = global.__battles.find(b => b.id === String(id));
  if (!battle) { res.status(404).json({ error: "Battle not found" }); return; }

  battle.likes += 1;
  await persistLikeToSupabase(battle.id, battle.likes);
  res.status(200).json({ likes: battle.likes });
};
