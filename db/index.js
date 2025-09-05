const { Pool } = require("pg");
require("dotenv").config();

const sanitize = (v) => (typeof v === "string" ? v.trim() : v);

const pool = new Pool({
  user: sanitize(process.env.DB_USER),
  host: sanitize(process.env.DB_HOST),
  database: sanitize(process.env.DB_NAME),
  password: sanitize(process.env.DB_PASSWORD),
  port: Number(sanitize(process.env.DB_PORT)) || 5432,
});
console.log({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  db: process.env.DB_NAME,
  port: process.env.DB_PORT,
  pass: (process.env.DB_PASSWORD || '').slice(0,2) + '***'
});
module.exports = pool;
