const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { body, validationResult } = require("express-validator");
const { read, write } = require("./storage");

const secret = () => process.env.JWT_SECRET || "development-only-change-this-secret";

function sign(user) {
  return jwt.sign({ id: user.id, role: user.role, name: user.name }, secret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || "7d"
  });
}

function requireAuth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Требуется авторизация" });
  try {
    req.user = jwt.verify(token, secret());
    next();
  } catch {
    return res.status(401).json({ error: "Сессия недействительна. Войдите снова." });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: "Недостаточно прав" });
    next();
  };
}

router.post("/register",
  body("name").trim().isLength({ min: 2, max: 60 }),
  body("email").trim().isEmail().normalizeEmail(),
  body("password").isLength({ min: 8, max: 100 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: "Проверьте введённые данные" });
    const users = await read("users.json");
    const email = req.body.email.toLowerCase();
    if (users.some(u => u.email === email)) return res.status(409).json({ error: "Пользователь с таким email уже существует" });
    const user = {
      id: require("crypto").randomUUID(),
      name: req.body.name.trim(),
      email,
      passwordHash: await bcrypt.hash(req.body.password, 12),
      role: "student",
      createdAt: new Date().toISOString()
    };
    users.push(user);
    await write("users.json", users);
    res.status(201).json({ token: sign(user), user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  }
);

router.post("/login",
  body("email").trim().isEmail(),
  body("password").isString().notEmpty(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: "Введите корректные данные" });
    const users = await read("users.json");
    const user = users.find(u => u.email === req.body.email.toLowerCase());
    if (!user || !(await bcrypt.compare(req.body.password, user.passwordHash))) {
      return res.status(401).json({ error: "Неверный email или пароль" });
    }
    res.json({ token: sign(user), user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  }
);

router.get("/me", requireAuth, async (req, res) => {
  const users = await read("users.json");
  const user = users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: "Пользователь не найден" });
  res.json({ id: user.id, name: user.name, email: user.email, role: user.role });
});

module.exports = router;
module.exports.requireAuth = requireAuth;
module.exports.requireRole = requireRole;
