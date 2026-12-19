const router = require("express").Router();
const { read } = require("./storage");

router.get("/", async (req, res) => {
  const materials = await read("materials.json");
  const q = String(req.query.q || "").trim().toLowerCase();
  const discipline = String(req.query.discipline || "").trim().toLowerCase();
  const page = Math.max(1, Number.parseInt(req.query.page || "1", 10));
  const limit = Math.min(24, Math.max(1, Number.parseInt(req.query.limit || "12", 10)));
  const filtered = materials.filter(m => {
    if (m.status !== "published") return false;
    const haystack = [m.title, m.discipline, m.topic, m.description, ...(Array.isArray(m.keywords) ? m.keywords : [])].join(" ").toLowerCase();
    return (!q || haystack.includes(q)) && (!discipline || String(m.discipline || "").toLowerCase().includes(discipline));
  }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const total = filtered.length;
  res.json({ items: filtered.slice((page - 1) * limit, page * limit), total, page, pages: Math.ceil(total / limit) });
});


router.get("/item/:id", async (req, res) => {
  const materials = await read("materials.json");
  const item = materials.find((material) => material.id === req.params.id && material.status === "published");
  if (!item) return res.status(404).json({ error: "Материал не найден" });
  res.json(item);
});

router.get("/disciplines", async (_req, res) => {
  const materials = await read("materials.json");
  const names = [...new Set(materials.filter(m => m.status === "published").map(m => m.discipline))].sort();
  res.json(names);
});

module.exports = router;
