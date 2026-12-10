import { Hono } from "hono";
import { app as base, handleError, type Env, type App } from "./base";
import { commerce } from "./commerce";
import { personal } from "./personal";
import { deliver, telegram } from "./telegram";
const app = new Hono<App>();
app.onError(handleError);
app
  .route("/", base)
  .route("/", telegram)
  .route("/", commerce)
  .route("/", personal);
app.notFound((c) =>
  c.json(
    {
      error: { code: "NOT_FOUND", message: "Маршрут не найден" },
      requestId: c.get("rid"),
    },
    404,
  ),
);
export default {
  fetch: app.fetch,
  async scheduled(_: ScheduledController, env: Env) {
    await deliver(env);
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE expires<?").bind(now),
      env.DB.prepare("DELETE FROM rate_limits WHERE expires<?").bind(now),
      env.DB.prepare("DELETE FROM telegram_updates WHERE at<?").bind(
        now - 7 * 86400000,
      ),
    ]);
  },
};
