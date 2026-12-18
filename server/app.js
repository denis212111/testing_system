const express = require("express");
const session = require("express-session");
const routes = require("./routes");
const app = express();
const port = Number(process.env.PORT || 5001);
const external = process.env.PUBLIC_URL
  ? new URL(process.env.PUBLIC_URL)
  : null;
if (
  external &&
  (external.protocol !== "https:" || external.origin !== process.env.PUBLIC_URL)
)
  throw Error(
    "PUBLIC_URL должен быть HTTPS-адресом без пути и завершающего слеша",
  );
app.use(
  "/static/katex",
  require("compression")(),
  express.static(require("node:path").dirname(require.resolve("katex"))),
);
app.use(
  "/static",
  require("compression")(),
  express.static(__dirname + "/../static", {
    setHeaders(res, path) {
      if (/\.(woff2|webp|svg)$/i.test(path))
        res.setHeader("Cache-Control", "public, max-age=86400");
    },
  }),
);
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  const viaProxy = external && req.headers.host === external.host;
  if (
    !viaProxy &&
    !["localhost:" + port, "127.0.0.1:" + port].includes(req.headers.host)
  )
    return res.sendStatus(403);
  if (
    req.method === "POST" &&
    (req.headers.origin !==
      (viaProxy ? external.origin : "http://" + req.headers.host) ||
      !req.is("application/json"))
  )
    return res.sendStatus(403);
  next();
});
app.use(express.json({ limit: "512kb" }));
app.use(
  session({
    name: "zachet.sid." + port,
    store: new (require("connect-pg-simple")(session))({
      pool: require("../database/db").pool,
      tableName: "web_sessions",
    }),
    secret:
      process.env.SESSION_SECRET ||
      require("node:crypto").randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: { sameSite: "strict", httpOnly: true, maxAge: 86400000 },
  }),
);
app.use(routes);
function errorPage(res, status) {
  const missing = status === 404;
  res.status(status).type("html").send(`<!doctype html>
  <html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${status} · Зачёт</title><link rel="stylesheet" href="/static/css/style.css">
  <script src="/static/js/theme.js"></script></head><body>
  <main class="login"><section class="card"><span class="pill">Зачёт · ${status}</span>
  <h1>${missing ? "Страница не найдена" : "Сервис временно недоступен"}</h1>
  <p>${missing ? "Проверьте адрес или вернитесь к своим тестам." : "Повторите запрос позже. Если ошибка останется, проверьте подключение к базе данных."}</p>
  <a class="button" href="/">На главную</a></section></main></body></html>`);
}
app.use((req, res) =>
  req.path.startsWith("/api/")
    ? res.status(404).json({ error: "Адрес не найден" })
    : errorPage(res, 404),
);
app.use((error, req, res, next) => {
  if (req.method === "GET" && !req.path.startsWith("/api/")) {
    console.error(error.code || error.name);
    return errorPage(res, 500);
  }
  if (error.status === 413)
    return res.status(413).json({ error: "Слишком большой объём данных" });
  if (!error.status) console.error(error.code || error.name);
  res.status(error.status || 500).json({
    error:
      error.status === 400
        ? error.message
        : error.code === "23505"
          ? "Такое имя уже занято"
          : "Ошибка сервера. Проверьте подключение к PostgreSQL.",
  });
});

module.exports = app;
