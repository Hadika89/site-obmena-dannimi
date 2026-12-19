const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const queues = new Map();

function filePath(name) { return path.join(DATA_DIR, name); }

async function read(name, fallback = []) {
  try {
    const raw = await fs.promises.readFile(filePath(name), "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

function write(name, value) {
  const previous = queues.get(name) || Promise.resolve();
  const next = previous.then(async () => {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    const target = filePath(name);
    const temp = `${target}.${process.pid}.tmp`;
    await fs.promises.writeFile(temp, JSON.stringify(value, null, 2), "utf8");
    await fs.promises.rename(temp, target);
  });
  queues.set(name, next.catch(() => {}));
  return next;
}

module.exports = { read, write };
