const router = require("express").Router();
const { body, validationResult } = require("express-validator");
const { read, write } = require("./storage");
const { requireAuth, requireRole } = require("./auth");

router.use(requireAuth, requireRole("moderator", "admin"));

router.get("/queue", async (_req, res) => {
  const materials = await read("materials.json");
  res.json(materials.filter(m => m.status === "pending"));
});

router.patch("/:id/publish", async (req, res) => {
  const materials = await read("materials.json");
  const item = materials.find(m => m.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Материал не найден" });
  if (item.status !== "pending") return res.status(409).json({ error: "Материал уже обработан" });
  item.status = "published";
  item.reviewedAt = new Date().toISOString();
  item.rejectionReason = "";
  await write("materials.json", materials);
  res.json({ message: "Материал опубликован", material: item });
});

router.patch("/:id/reject", body("reason").trim().isLength({ min: 3, max: 300 }), async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: "Укажите причину отклонения" });
  const materials = await read("materials.json");
  const item = materials.find(m => m.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Материал не найден" });
  if (item.status !== "pending") return res.status(409).json({ error: "Материал уже обработан" });
  item.status = "rejected";
  item.rejectionReason = req.body.reason.trim();
  item.reviewedAt = new Date().toISOString();
  await write("materials.json", materials);
  res.json({ message: "Материал отклонён", material: item });
});

module.exports = router;
