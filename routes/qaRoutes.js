const express = require("express");
const router = express.Router();
const { answerQuestion, answerWithLLM } = require("../controllers/qaController");

router.post("/", answerQuestion);
router.post("/llm", answerWithLLM);

module.exports = router;


