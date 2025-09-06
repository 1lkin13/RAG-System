const pool = require("../db");
const { generateEmbedding, DIM } = require("../utils/embedding");

async function uploadDocument(req, res) {
  try {
    console.log("UPLOAD REQ BODY:", req.body);

    const { content, embedding } = req.body;

    if (!content) {
      console.warn("Content missing in request");
      return res.status(400).json({ error: "Content gerekli" });
    }

    // Yardımcılar: boyutu sabitle ve vektör literal oluştur
    const normalizeToDim = (arr, dim) => {
      const nums = (arr || []).map((n) => Number(n) || 0);
      if (nums.length >= dim) return nums.slice(0, dim);
      if (nums.length === 0) return new Array(dim).fill(0);
      
      // Güvenli array oluşturma
      const result = [...nums];
      const diff = dim - nums.length;
      for (let i = 0; i < diff; i++) {
        result.push(0);
      }
      return result;
    };
    const toVectorLiteral = (value, dim) => {
      let vectorArray;
      if (Array.isArray(value)) {
        vectorArray = value;
      } else if (typeof value === "string") {
        try {
          vectorArray = JSON.parse(value);
        } catch (e) {
          console.warn("UPLOAD DEBUG: embedding string JSON.parse hatası, boş dizi kullanılacak");
          vectorArray = [];
        }
      } else {
        vectorArray = [];
      }
      const fixed = normalizeToDim(vectorArray, dim);
      return `[${fixed.map((n) => Number(n) || 0).join(",")}]`;
    };

    // embedding yoksa, content'ten üret
    const rawVector = Array.isArray(embedding) ? embedding : await generateEmbedding(content);
    console.log("UPLOAD DEBUG: rawVector type:", Array.isArray(rawVector) ? "array" : typeof rawVector);
    console.log("UPLOAD DEBUG: rawVector length:", Array.isArray(rawVector) ? rawVector.length : "n/a");
    if (Array.isArray(rawVector)) {
      const min = Math.min(...rawVector);
      const max = Math.max(...rawVector);
      const norm = Math.sqrt(rawVector.reduce((s, v) => s + (v * v), 0));
      console.log("UPLOAD DEBUG: rawVector min/max/norm:", min, max, norm.toFixed(4));
    }
    const vectorLiteral = toVectorLiteral(rawVector, DIM);
    console.log("UPLOAD DEBUG: vectorLiteral length:", vectorLiteral.length);
    console.log("UPLOAD DEBUG: vectorLiteral prefix:", vectorLiteral.slice(0, 64), "...");

    const result = await pool.query(
      "INSERT INTO documents (content, embedding) VALUES ($1, CAST($2 AS vector)) RETURNING id, content, created_at",
      [content, vectorLiteral]
    );

    // Basit chunking: ~500 karakterlik parçalara böl ve yaz
    const docId = result.rows[0].id;
    const CHUNK = 500;
    const pieces = String(content).match(new RegExp(`.{1,${CHUNK}}`, 'g')) || [content];
    for (const piece of pieces) {
      const vec = await generateEmbedding(piece);
      const arr = (vec || []).map((n)=>Number(n)||0);
      const fixed = normalizeToDim(arr, DIM);
      const lit = `[${fixed.join(',')}]`;
      await pool.query(
        "INSERT INTO chunks (doc_id, content, embedding) VALUES ($1, $2, CAST($3 AS vector))",
        [docId, piece, lit]
      );
    }

    console.log("Inserted document ID:", result.rows[0].id);

    res.json(result.rows[0]);
  } catch (err) {
    console.error("UPLOAD ERROR:", err);
    res.status(500).json({ error: "Database error" });
  }
}

module.exports = { uploadDocument };