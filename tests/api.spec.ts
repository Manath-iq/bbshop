import { test, expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { Food } from "../shared/domain";
async function init(ctx: APIRequestContext) {
  expect((await ctx.post("/api/auth/demo")).ok()).toBe(true);
}
const data = {
  lines: [{ id: "vanilla-pro", qty: 1, price: 32900 }],
  notify: true,
  note: "",
  requested: null as number | null,
};
async function booked(ctx: APIRequestContext) {
  const first = await (await ctx.post("/api/orders/quote", { data })).json();
  const draft = { ...data, requested: first.slots[0] };
  const quote = await (
    await ctx.post("/api/orders/quote", { data: draft })
  ).json();
  return { ...draft, quote: quote.quote, expires: quote.expires };
}
test("slot exclusivity, replay, privacy, version, cancellation and refreshed costs", async ({
  request,
  playwright,
  baseURL,
}) => {
  await init(request);
  const other = await playwright.request.newContext({ baseURL });
  await init(other);
  try {
    const payload = await booked(request),
      keys = [randomUUID(), randomUUID()];
    const post = (key: string, body = payload) =>
      request.post("/api/orders", {
        data: body,
        headers: { "Idempotency-Key": key },
      });
    const replies = await Promise.all(keys.map((k) => post(k)));
    expect(replies.map((r) => r.status()).sort()).toEqual([200, 409]);
    const idx = replies.findIndex((r) => r.ok());
    const order = await replies[idx].json();
    expect((await (await post(keys[idx])).json()).id).toBe(order.id);
    expect(
      (await post(keys[idx], { ...payload, note: "другой" })).status(),
    ).toBe(409);
    expect((await other.get("/api/orders/" + order.id)).status()).toBe(404);
    expect((await request.get("/api/staff/orders")).status()).toBe(401);
    await other.post("/api/demo/staff");
    expect(await (await other.get("/api/staff/orders")).json()).toEqual([]);
    expect(
      (
        await request.post("/api/orders/" + order.id + "/cancel", {
          data: { nextStatus: "cancelled", expectedVersion: 8 },
        })
      ).status(),
    ).toBe(409);
    expect(
      (
        await request.post("/api/orders/" + order.id + "/cancel", {
          data: { nextStatus: "cancelled", expectedVersion: 1 },
        })
      ).ok(),
    ).toBe(true);
    const draft = await booked(request);
    expect(draft.requested).toBe(payload.requested);
    await request.post("/api/demo/staff");
    const catalog = await (await request.get("/api/staff/catalog")).json(),
      f = catalog.products.find((x: Food) => x.id === "vanilla-pro");
    expect(
      (
        await request.patch("/api/staff/products/vanilla-pro", {
          data: { ...f, price: 35900 },
        })
      ).ok(),
    ).toBe(true);
    expect((await post(randomUUID(), draft)).status()).toBe(409);
    expect(
      (await (await request.get("/api/orders/" + order.id)).json()).items[0]
        .price,
    ).toBe(32900);
    expect(
      (await (await other.get("/api/products/vanilla-pro")).json()).price,
    ).toBe(32900);
    expect(
      (
        await request.post("/api/mix/quote", {
          data: { size: 350, ids: ["milk", "oat"] },
        })
      ).status(),
    ).toBe(422);
  } finally {
    await other.dispose();
  }
});
