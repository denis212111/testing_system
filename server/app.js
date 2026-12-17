const express = require("express");
const session = require("express-session");
const routes = require("./routes");
const app = express();
const port = Number(process.env.PORT || 5001);
app.use("/static", express.static(__dirname + "/../static"));
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!["localhost:" + port, "127.0.0.1:" + port].includes(req.headers.host))
    return res.sendStatus(403);
  if (
    req.method === "POST" &&
    (req.headers.origin !== "http://" + req.headers.host ||
      !req.is("application/json"))
  )
    return res.sendStatus(403);
  next();
});
app.use(express.json({ limit: "512kb" }));
app.use(
  session({
    name: "zachet.sid",
    secret: require("node:crypto").randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: { sameSite: "strict", httpOnly: true, maxAge: 86400000 },
  }),
);
app.use(routes);
app.use((error, req, res, next) => {
  if (!error.status) console.error(error.code || error.name);
  res
    .status(error.status || 500)
    .json({
      error:
        error.status === 400
          ? error.message
          : error.code === "23505"
            ? "Такое имя уже занято"
            : "Ошибка сервера. Проверьте подключение к PostgreSQL.",
    });
});

module.exports = app;
