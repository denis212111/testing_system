const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { once } = require("node:events");
const { pool } = require("../database/db");
const app = require("../server/app");

test("Страницы ошибок при неверном адресе и недоступной базе", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  async function get(path) {
    const req = http.get({
      host: "127.0.0.1",
      port: server.address().port,
      path,
      headers: { host: "127.0.0.1:" + (process.env.PORT || 5001) },
    });
    const [res] = await once(req, "response");
    let body = "";
    res.setEncoding("utf8");
    for await (const chunk of res) body += chunk;
    return { body, status: res.statusCode };
  }
  for (const path of ["/missing", "/?page=missing"]) {
    const result = await get(path);
    assert.equal(result.status, 404);
    assert.match(result.body, /Страница не найдена/);
  }
  t.mock.method(pool, "connect", async () => {
    throw Error("test database unavailable");
  });
  t.mock.method(console, "error", () => {});
  const result = await get("/");
  assert.equal(result.status, 500);
  assert.match(result.body, /Сервис временно недоступен/);
  assert.doesNotMatch(result.body, /test database unavailable/);
});
