require("dotenv").config();
const pool = require("../db");
const { generateEmbedding } = require("../utils/embedding");

async function main() {
  try {
    const textArg = process.argv.slice(2).join(" ") || "qalaktikalar və qara dəliklər";
    const embedding = generateEmbedding(textArg);
    const vectorLiteral = `[${embedding.map((n) => Number(n) || 0).join(",")}]`;
    const topK = 5;

    const sql = `
      SELECT id, left(content, 80) AS content,
             embedding <-> CAST($1 AS vector) AS distance
      FROM documents
      ORDER BY embedding <-> CAST($1 AS vector)
      LIMIT $2
    `;

    const { rows } = await pool.query(sql, [vectorLiteral, topK]);
    console.log(JSON.stringify({ text: textArg, count: rows.length, rows }, null, 2));
  } catch (err) {
    console.error("DEBUG QUERY ERROR:", err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();


