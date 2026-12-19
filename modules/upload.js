const router = require("express").Router();
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { body, validationResult } = require("express-validator");
const { read, write } = require("./storage");
const { requireAuth } = require("./auth");

const uploadDir = path.join(__dirname, "..", "uploads");
fs.mkdirSync(uploadDir, { recursive: true });
const allowed = new Set([".pdf", ".docx", ".txt"]);
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
});
const maxMb = Number(process.env.MAX_FILE_MB || 20);
const upload = multer({
  storage,
  limits: { fileSize: maxMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowed.has(ext)) return cb(new Error("Разрешены только PDF, DOCX и TXT"));
    cb(null, true);
  }
});

router.post("/", requireAuth, upload.single("file"), [
  body("title").trim().isLength({ min: 2, max: 120 }),
  body("discipline").trim().isLength({ min: 2, max: 80 }),
  body("topic").trim().isLength({ min: 2, max: 120 }),
  body("description").optional({ values: "falsy" }).trim().isLength({ max: 500 }),
  body("keywords").optional({ values: "falsy" }).trim().isLength({ max: 200 })
], async (req, res) => {
  const errors = validationResult(req);
  if (errors.isEmpty() === false) {
    if (req.file) fs.promises.unlink(req.file.path).catch(() => {});
    return res.status(400).json({ error: "Заполните обязательные поля корректно" });
  }
  if (!req.file) return res.status(400).json({ error: "Выберите файл" });
  const materials = await read("materials.json");
  const item = {
    id: crypto.randomUUID(),
    title: req.body.title.trim(),
    discipline: req.body.discipline.trim(),
    topic: req.body.topic.trim(),
    description: (req.body.description || "").trim(),
    keywords: (req.body.keywords || "").split(",").map(s => s.trim()).filter(Boolean),
    originalName: req.file.originalname,
    storedName: req.file.filename,
    mimeType: req.file.mimetype,
    size: req.file.size,
    authorId: req.user.id,
    authorName: req.user.name,
    status: "pending",
    rejectionReason: "",
    downloadCount: 0,
    createdAt: new Date().toISOString(),
    reviewedAt: null
  };
  materials.unshift(item);
  await write("materials.json", materials);
  res.status(201).json({ message: "Материал отправлен на модерацию", material: item });
});

router.get("/mine", requireAuth, async (req, res) => {
  const materials = await read("materials.json");
  res.json(materials.filter(m => m.authorId === req.user.id));
});

router.get("/:id/download", requireAuth, async (req, res) => {
  const materials = await read("materials.json");
  const item = materials.find(m => m.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Материал не найден" });
  if (item.status !== "published" && item.authorId !== req.user.id && !["moderator", "admin"].includes(req.user.role)) {
    return res.status(403).json({ error: "Материал ещё не опубликован" });
  }
  const file = path.join(uploadDir, path.basename(item.storedName));
  if (!fs.existsSync(file)) return res.status(404).json({ error: "Файл отсутствует в хранилище" });
  item.downloadCount += 1;
  await write("materials.json", materials);
  res.download(file, item.originalName);
});

router.delete("/:id", requireAuth, async (req, res) => {
  const materials = await read("materials.json");
  const item = materials.find(m => m.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Материал не найден" });
  if (item.authorId !== req.user.id && req.user.role !== "admin") return res.status(403).json({ error: "Недостаточно прав" });
  const next = materials.filter(m => m.id !== item.id);
  await write("materials.json", next);
  fs.promises.unlink(path.join(uploadDir, path.basename(item.storedName))).catch(() => {});
  res.json({ message: "Материал удалён" });
});

module.exports = router;
