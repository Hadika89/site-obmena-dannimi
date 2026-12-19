const router = require("express").Router();
const { body, validationResult } = require("express-validator");
const { read, write } = require("./storage");
const { requireAuth, requireRole } = require("./auth");

router.use(requireAuth, requireRole("admin"));

router.get("/users", async (_req, res) => {
  const users = await read("users.json");
  res.json(users.map(({ id, name, email, role, createdAt }) => ({ id, name, email, role, createdAt })));
});

router.patch("/users/:id/role", body("role").isIn(["student", "moderator", "admin"]), async (req, res) => {
  if (!validationResult(req).isEmpty()) return res.status(400).json({ error: "Недопустимая роль" });
  const users = await read("users.json");
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: "Пользователь не найден" });
  user.role = req.body.role;
  await write("users.json", users);
  res.json({ message: "Роль обновлена" });
});

router.get("/stats", async (_req, res) => {
  const [users, materials] = await Promise.all([read("users.json"), read("materials.json")]);
  res.json({
    users: users.length,
    materials: materials.length,
    pending: materials.filter(m => m.status === "pending").length,
    published: materials.filter(m => m.status === "published").length
  });
});

module.exports = router;
