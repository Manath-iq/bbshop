import { dateKey, numberLabel, rub, statuses, time, type Order } from "./domain";

export function widgetData(order: Order, demo = false) {
  return JSON.stringify({
    number: numberLabel(order.num),
    status: order.status,
    version: order.version,
    early: time(order.early),
    eta: time(order.eta),
    deadline: order.eta,
    day: dateKey(order.eta).slice(5).split("-").reverse().join("."),
    total: rub(order.total),
    items: order.items.slice(0, 2).map((item) =>
      `${Array.from(item.name).slice(0, 32).join("")} × ${item.qty}`,
    ),
    more: Math.max(0, order.items.length - 2),
    demo,
  });
}

export function widgetCaption(order: Order, demo = false) {
  const active = ["pending", "accepted", "preparing"].includes(order.status);
  return [
    `BB SHOP · ${numberLabel(order.num)} · ${statuses[order.status]}`,
    demo ? "Пробный заказ · без оплаты и выдачи" : "",
    active ? `${dateKey(order.eta)} · ориентировочно ${time(order.early)}–${time(order.eta)} · МСК` : "",
    order.status === "ready" ? "Покажите номер сотруднику у стойки." : "",
    ...order.items.slice(0, 2).map((item) => `${Array.from(item.name).slice(0, 48).join("")} × ${item.qty}`),
    order.items.length > 2 ? `Ещё позиций: ${order.items.length - 2}` : "",
    demo ? rub(order.total) : `${rub(order.total)} · оплата при получении`,
    "Рамус Молл · рядом с DDX",
    order.reason,
  ].filter(Boolean).join("\n");
}

// Telegram profile 1: inline code only, no network, fonts or external assets.
// The same source is used by sendWidget and the sandboxed demo preview.
export const orderWidgetHtml = `<!doctype html>
<html lang="ru"><head><style>
* { box-sizing: border-box; }
body { margin: 0; padding: 0; font: 14px/1.35 system-ui,sans-serif; background: #141613; color: #f3f4eb; }
.ticket { padding: 20px; }
.top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.brand { font-weight: 900; font-size: 1.05em; letter-spacing: -.05em; }
.brand span { color: #d2f66a; }
.muted { color: #acb0a4; font-size: .8em; }
.number { font-size: clamp(2.6em,15vw,4em); line-height: 1.15; font-weight: 750; letter-spacing: -.065em; margin: 18px 0 4px; font-variant-numeric: tabular-nums; }
.status { color: #d2f66a; font-size: 1.15em; font-weight: 650; margin-bottom: 20px; }
.rail { display: flex; gap: 5px; }
.segment { flex: 1; height: 5px; border-radius: 4px; background: #363a31; transition: background-color 200ms ease-out; }
.segment.done { background: #d2f66a; }
.labels { display: flex; justify-content: space-between; margin-top: 8px; color: #acb0a4; font-size: .72em; }
.estimate { background: #232620; border-radius: 16px; padding: 14px; margin-top: 18px; }
.estimate strong { display: block; font-size: 1.35em; margin-top: 4px; font-variant-numeric: tabular-nums; }
.estimate.ready { background: #d2f66a; color: #141613; }
.estimate.ready .muted { color: #394126; }
.items { margin: 16px 0 12px; font-size: .9em; overflow-wrap: break-word; }
.item { margin: 5px 0; }
.total { display: flex; justify-content: space-between; gap: 8px; align-items: center; padding-top: 12px; border-top: 1px dashed #363a31; }
.total strong { white-space: nowrap; }
.footer { padding: 16px 20px max(16px,env(safe-area-inset-bottom)); background: #232620; border-radius: 20px 20px 0 0; font-size: .85em; }
.footer small { display: block; color: #acb0a4; margin-top: 3px; }
@media (max-width: 250px) { .ticket { padding: 14px; } .total { flex-wrap: wrap; } }
@media (prefers-reduced-motion: reduce) { .segment { transition: none; } }
</style></head><body>
<main><div class="ticket">
<div class="top"><div class="brand">BB SHOP<span>.</span></div><span class="muted" id="kind">САМОВЫВОЗ</span></div>
<div class="number" id="number">BB SHOP</div><div class="status" id="status">Откройте заказ</div>
<div class="rail" aria-hidden="true"><div class="segment"></div><div class="segment"></div><div class="segment"></div><div class="segment"></div><div class="segment"></div></div>
<div class="labels"><span>Отправлен</span><span>Готовим</span><span>Выдан</span></div>
<div class="estimate" id="estimate"><span class="muted" id="hint">Статус заказа</span><strong id="value">Данные недоступны</strong></div>
<div class="items" id="items"></div>
<div class="total"><span class="muted" id="payment">При получении</span><strong id="total"></strong></div>
</div><footer class="footer">Рамус Молл<small>BB SHOP · рядом с DDX</small></footer></main>
<script>
const widget = window.TelegramWidget;
const stages = ['pending','accepted','preparing','ready','completed'];
const labels = {pending:'Ждём подтверждения',accepted:'Заказ принят',preparing:'Готовим ваш заказ',ready:'Можно забирать!',completed:'Заказ выдан',cancelled:'Заказ отменён',rejected:'Заказ не принят',not_collected:'Заказ не забрали'};
function text(id, value) { document.getElementById(id).textContent = value; }
function render() {
  let data;
  try { data = JSON.parse(widget.chatData); } catch { return; }
  if (!data) return;
  text('number',data.number);
  text('status',labels[data.status] || 'Откройте заказ');
  text('kind',data.demo ? 'ДЕМО' : 'САМОВЫВОЗ');
  text('payment',data.demo ? 'Пробный заказ' : 'При получении');
  text('total',data.total);
  const index = stages.indexOf(data.status);
  document.querySelectorAll('.segment').forEach((el,i) => el.classList.toggle('done',index >= i));
  document.getElementById('estimate').classList.toggle('ready',data.status === 'ready');
  let hint = data.day + ' · ориентировочно · МСК';
  let value = data.early + '–' + data.eta;
  if (index >= 0 && index < 3 && Date.now() > data.deadline) { hint = 'Готовность ещё не подтверждена'; value = 'Уточняем время'; }
  if (data.status === 'ready') { hint = 'Ваш заказ у стойки'; value = 'Покажите ' + data.number; }
  if (data.status === 'completed') { hint = 'До следующей тренировки'; value = 'Спасибо за заказ!'; }
  if (index < 0) { hint = 'Подробности в заказе'; value = labels[data.status] || 'Откройте приложение'; }
  text('hint',hint);
  text('value',value);
  const items = document.getElementById('items');
  items.textContent = '';
  const lines = data.items.concat(data.more ? ['Ещё позиций: ' + data.more] : []);
  lines.forEach(line => { const el = document.createElement('div'); el.className = 'item'; el.textContent = line; items.appendChild(el); });
}
if (widget) { widget.onEvent('chatDataChanged',render); render(); widget.ready(); setInterval(render,30000); }
</script></body></html>`;

export function widgetPreview(order: Order) {
  // Escaping '<' prevents order text from closing the script element.
  const data = JSON.stringify(widgetData(order, true)).replaceAll("<", "\\u003c");
  return orderWidgetHtml.replace("<script>", `<script>window.TelegramWidget={chatData:${data},onEvent(){},ready(){}};</script><script>`);
}
