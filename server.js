require("dotenv").config();
const express = require("express");
const app = express();

const uploadRoutes = require("./routes/uploadRoutes");
const queryRoutes = require("./routes/queryRoutes");
const qaRoutes = require("./routes/qaRoutes");

app.use(express.json());
app.use(express.static("public"));

app.use("/upload", uploadRoutes);
app.use("/query", queryRoutes);
app.use("/qa", qaRoutes);

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
