const express = require("express");
const router = express.Router();
const { uploadDocument } = require("../controllers/uploadController");

router.post("/", uploadDocument);

module.exports = router;
