const { pool } = require("./database/db");
const app = require("./server/app");
const port = Number(process.env.PORT || 5001);

pool
  .query("SELECT id FROM users LIMIT 1")
  .then(() =>
    app.listen(port, "127.0.0.1", () =>
      console.log("http://127.0.0.1:" + port),
    ),
  );
