const pool = require("../db");
const { generateEmbedding, DIM } = require("../utils/embedding");

async function queryDocument(req, res) {
  try {
    let { embedding, text, k = 5 } = req.body;

    // console.log("QUERY REQ BODY:", req.body);

    // embedding yoxdursa, text-dən generate et
    if (!embedding && text) {
      // console.log("Generating embedding for text:", text);
      embedding = await generateEmbedding(text);
      // console.log("Generated embedding, first 10 values:", embedding.slice(0, 10), "...");
    }

    if (!embedding) {
      console.warn("Neither embedding nor text provided");
      return res.status(400).json({ error: "embedding veya text gerekli" });
    }

    // embedding array-normalize et DIM-ə uyğun
    const normalizeToDim = (arr, dim) => {
      const nums = (arr || []).map((n) => Number(n) || 0);
      if (nums.length >= dim) return nums.slice(0, dim);
      return nums.concat(new Array(dim - nums.length).fill(0));
    };

    const vectorArray = normalizeToDim(
      Array.isArray(embedding) ? embedding : JSON.parse(embedding || "[]"),
      DIM
    );
    const vectorLiteral = `[${vectorArray.map((n) => Number(n) || 0).join(",")}]`;
    // console.log("QUERY DEBUG: embedding length:", vectorArray.length);
    const topK = Math.max(1, parseInt(k, 10) || 5);
    // console.log("Top K for query:", topK);

    // parametrized query ilə təhlükəsiz
    const query = `
      WITH q AS (
        SELECT CAST($1 AS vector) AS v
      )
      SELECT d.id,
             d.content,
             d.embedding <-> (SELECT v FROM q)            AS distance,
             similarity(d.content, $3::text)              AS text_sim
      FROM documents d
      ORDER BY distance ASC, text_sim DESC
      LIMIT $2
    `;

    const rawText = typeof text === 'string' ? text : '';
    const result = await pool.query(query, [vectorLiteral, topK, rawText]);

    res.json(result.rows);
  } catch (err) {
    console.error("QUERY ERROR:", err);
    res.status(500).json({ error: "Database error" });
  }
}

module.exports = { queryDocument };
