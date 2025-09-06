const pool = require("../db");
const { generateEmbedding, DIM } = require("../utils/embedding");

function extractAnswerFromSentence(sentence, question) {
  if (!sentence) return "";
  const s = String(sentence);
  // Sayı + birim yakala (sm/cm/m, %, yıl/gün/saat vb.)
  const unitPattern = /(sm|cm|mm|m|km|%|faiz|saniyə|saniye|dəqiqə|dakika|saat|gün|ay|il|yıl|°C|kg|g|mb|mph|km\/s|km\/h)/i;
  const numUnitRegex = /([0-9]+(?:[\.,][0-9]+)?)\s*(sm|cm|mm|m|km|%|faiz|saniyə|saniye|dəqiqə|dakika|saat|gün|ay|il|yıl|°C|kg|g|mb|mph|km\/s|km\/h)/gi;
  const numOnlyRegex = /([0-9]+(?:[\.,][0-9]+)?)/g;

  let match = numUnitRegex.exec(s);
  if (match) {
    return match[1].replace(",", ".") + " " + match[2];
  }
  // Birim yoksa sadece sayı dön
  let match2 = numOnlyRegex.exec(s);
  if (match2) {
    return match2[1].replace(",", ".");
  }
  // Hiçbiri yoksa cümleyi kısa döndür
  return s.trim().slice(0, 160);
}

async function answerQuestion(req, res) {
  try {
    let { question, k = 5 } = req.body;
    if (!question || typeof question !== "string") {
      return res.status(400).json({ error: "question gerekli" });
    }

    const emb = await generateEmbedding(question);
    const nums = (emb || []).map((n) => Number(n) || 0);
    const fixed = nums.length >= DIM ? nums.slice(0, DIM) : nums.concat(new Array(DIM - nums.length).fill(0));
    const vectorLiteral = `[${fixed.map((n) => Number(n) || 0).join(",")}]`;
    const topK = Math.max(1, parseInt(k, 10) || 5);

    const sql = `
      WITH q AS (
        SELECT CAST($1 AS vector) AS v, $3::text AS question
      ),
      c AS (
        SELECT doc_id, content, embedding <-> (SELECT v FROM q) AS distance
        FROM chunks
        ORDER BY distance ASC
        LIMIT $2
      ),
      scored AS (
        SELECT doc_id, content AS sentence, distance,
               similarity(content, (SELECT question FROM q)) AS text_sim
        FROM c
        WHERE length(content) > 10
      )
      SELECT sentence, doc_id, distance, text_sim
      FROM scored
      ORDER BY distance ASC, text_sim DESC
      LIMIT 5;
    `;

    let { rows } = await pool.query(sql, [vectorLiteral, topK, question]);
    // Fallback: Vektör eşleşmesi zayıfsa yalnız trigram similarity ile ara
    if (!rows || rows.length === 0) {
      const tf = await pool.query(
        `SELECT content AS sentence, doc_id, 1e9 AS distance, similarity(content, $1::text) AS text_sim
         FROM chunks
         WHERE length(content) > 10
         ORDER BY text_sim DESC
         LIMIT $2`,
        [question, topK]
      );
      rows = tf.rows;
    }
    const top = rows && rows[0];
    const answer = top ? extractAnswerFromSentence(top.sentence, question) : "";
    return res.json({ question, k: topK, answer, source: top || null, candidates: rows });
  } catch (err) {
    console.error("QA ERROR:", err);
    return res.status(500).json({ error: "QA error" });
  }
}

module.exports = { answerQuestion };
/**
 * LLM (Gemini) grounded QA
 */
const { GoogleGenerativeAI } = require("@google/generative-ai");
async function answerWithLLM(req, res) {
  try {
    let { question, k = 5 } = req.body;
    if (!question) return res.status(400).json({ error: "question gerekli" });

    // 1) Query embedding
    const emb = await generateEmbedding(question);
    const nums = (emb || []).map((n) => Number(n) || 0);
    const fixed = nums.length >= DIM ? nums.slice(0, DIM) : nums.concat(new Array(DIM - nums.length).fill(0));
    const vectorLiteral = `[${fixed.map((n) => Number(n) || 0).join(",")}]`;
    const topK = Math.max(1, parseInt(k, 10) || 5);

    // 2) Top-k chunks
    const sql = `
      WITH q AS (SELECT CAST($1 AS vector) AS v)
      SELECT content, embedding <-> (SELECT v FROM q) AS distance
      FROM chunks
      ORDER BY distance ASC
      LIMIT $2`;
    let { rows } = await pool.query(sql, [vectorLiteral, topK]);
    if (!rows || rows.length === 0) {
      const tf = await pool.query(
        `SELECT content, 1e9 AS distance FROM chunks WHERE length(content) > 10 ORDER BY similarity(content, $1::text) DESC LIMIT $2`,
        [question, topK]
      );
      rows = tf.rows;
    }
    const context = rows.map((r, i) => `(${i+1}) ${r.content}`).join("\n\n");

    // 3) LLM çağrısı
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return res.status(500).json({ error: "GEMINI_API_KEY eksik" });
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const prompt = `Aşağıda sadece benim sağladığım materyaller var. Sadece bu metinlere dayanarak kısa ve kesin cevap ver. Eğer cevabı metinlerde bulamazsan 'Bu haqqda məlumat yoxdur bazada' de.\n\nSual: ${question}\n\nMateriallar:\n${context} Toplama çıxmma vurma kimi riyazi emeliyyatlari özün et bazada olmmasada dataya görə`;
    const resp = await model.generateContent({ contents: [{ role: "user", parts: [{ text: prompt }] }] });
    const text = resp.response.text();

    return res.json({ question, k: topK, answer: text, context: rows });
  } catch (err) {
    console.error("QA LLM ERROR:", err);
    return res.status(500).json({ error: "QA LLM error" });
  }
}

module.exports.answerWithLLM = answerWithLLM;

/**
 * LLM (Gemini) grounded QA - Stream endpoint
 */
async function answerWithLLMStream(req, res) {
  try {
    const { question, k = 5 } = req.query;
    if (!question) return res.status(400).json({ error: "question gerekli" });

    // 1) Query embedding
    const emb = await generateEmbedding(question);
    const nums = (emb || []).map((n) => Number(n) || 0);
    const fixed = nums.length >= DIM ? nums.slice(0, DIM) : nums.concat(new Array(DIM - nums.length).fill(0));
    const vectorLiteral = `[${fixed.map((n) => Number(n) || 0).join(",")}]`;
    const topK = Math.max(1, parseInt(k, 10) || 5);

    // 2) Top-k chunks
    const sql = `
      WITH q AS (SELECT CAST($1 AS vector) AS v)
      SELECT content, embedding <-> (SELECT v FROM q) AS distance
      FROM chunks
      ORDER BY distance ASC
      LIMIT $2`;
    let { rows } = await pool.query(sql, [vectorLiteral, topK]);
    if (!rows || rows.length === 0) {
      const tf = await pool.query(
        `SELECT content, 1e9 AS distance FROM chunks WHERE length(content) > 10 ORDER BY similarity(content, $1::text) DESC LIMIT $2`,
        [question, topK]
      );
      rows = tf.rows;
    }
    const context = rows.map((r, i) => `(${i+1}) ${r.content}`).join("\n\n");

    // 3) LLM çağrısı
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return res.status(500).json({ error: "GEMINI_API_KEY eksik" });
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const prompt = `Aşağıda sadece benim sağladığım materyaller var. Sadece bu metinlere dayanarak kısa ve kesin cevap ver. Eğer cevabı metinlerde bulamazsan 'Bilmirəm' de.\n\nSual: ${question}\n\nMateriallar:\n${context}`;
    
    // Stream response
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Cache-Control'
    });

    const result = await model.generateContentStream({ contents: [{ role: "user", parts: [{ text: prompt }] }] });
    let fullResponse = '';
    
    for await (const chunk of result.stream) {
      const chunkText = chunk.text();
      fullResponse += chunkText;
      
      res.write(`data: ${JSON.stringify({ type: 'chunk', content: chunkText })}\n\n`);
    }
    
    res.write(`data: ${JSON.stringify({ type: 'done', fullResponse })}\n\n`);
    res.end();
    
  } catch (err) {
    console.error("QA LLM STREAM ERROR:", err);
    res.write(`data: ${JSON.stringify({ type: 'error', error: 'QA LLM error' })}\n\n`);
    res.end();
  }
}

module.exports.answerWithLLMStream = answerWithLLMStream;


