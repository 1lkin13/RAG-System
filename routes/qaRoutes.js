const express = require("express");
const router = express.Router();
const { answerQuestion, answerWithLLM, answerWithLLMStream } = require("../controllers/qaController");

router.post("/", answerQuestion);
router.post("/llm", answerWithLLM);
router.get("/llm/stream", answerWithLLMStream);

module.exports = router;


