const express = require("express");
const router = express.Router();
const { queryDocument } = require("../controllers/queryController");
const pool = require("../db");

router.post("/", queryDocument);

// Tüm verileri getir (modal için)
router.get("/all", async (req, res) => {
  try {
    const docs = await pool.query("SELECT id, content, created_at FROM documents ORDER BY id DESC LIMIT 500");
    const chunks = await pool.query("SELECT id, doc_id, content, created_at FROM chunks ORDER BY id DESC LIMIT 500");
    res.json({ documents: docs.rows, chunks: chunks.rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "fetch-all failed" });
  }
});

// Bütün verileri sil (modal içindeki 'Boşalt' için)
router.delete("/all", async (req, res) => {
  try {
    await pool.query("TRUNCATE TABLE chunks, documents RESTART IDENTITY CASCADE");
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "clear-all failed" });
  }
});

module.exports = router;
