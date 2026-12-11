import { Resvg } from "@cf-wasm/resvg";
import fontBase64 from "./assets/noto-sans.json";
import { dateKey, numberLabel, rub, statuses, time, type Order } from "../shared/domain";

const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
}[char]!));
const short = (value: string, limit: number) => {
  const chars = Array.from(value);
  return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : value;
};

export function orderCardSvg(order: Order, demo: boolean) {
  const steps = ["pending", "accepted", "preparing", "ready", "completed"];
  const index = steps.indexOf(order.status);
  const ready = order.status === "ready";
  const title = ready ? "Можно забирать!" : statuses[order.status] ?? "Откройте заказ";
  let hint = `${dateKey(order.eta)} · ориентировочно · МСК`;
  let estimate = `${time(order.early)}–${time(order.eta)}`;
  if (index >= 0 && index < 3 && Date.now() > order.eta) {
    hint = "Готовность ещё не подтверждена";
    estimate = "Уточняем время";
  } else if (ready) {
    hint = demo ? "Тестовый статус готовности" : "Ваш заказ у стойки";
    estimate = `Покажите ${numberLabel(order.num)}`;
  } else if (order.status === "completed") {
    hint = "До следующей тренировки";
    estimate = "Спасибо за заказ!";
  } else if (index < 0) {
    hint = "Подробности под карточкой";
    estimate = title;
  }
  const text = (x: number, y: number, size: number, color: string, value: string) =>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${color}">${escape(value)}</text>`;
  const bars = steps.map((_, i) =>
    `<rect x="${40 + i * 114}" y="252" width="104" height="8" rx="4" fill="${i <= index ? "#d2f66a" : "#363a31"}"/>`,
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="820" viewBox="0 0 640 820">
    <rect width="640" height="820" fill="#141613"/>
    <g font-family="Noto Sans">
      ${text(40, 56, 27, "#f3f4eb", "BB SHOP.")}
      ${text(440, 56, 18, "#acb0a4", demo ? "ПРОБНЫЙ ЗАКАЗ" : "САМОВЫВОЗ")}
      ${text(36, 166, 82, "#f3f4eb", numberLabel(order.num))}
      ${text(40, 218, 29, "#d2f66a", title)}
      ${bars}
      ${text(40, 290, 17, "#acb0a4", "Отправлен")}
      ${text(275, 290, 17, "#acb0a4", "Готовим")}
      ${text(540, 290, 17, "#acb0a4", "Выдан")}
      <rect x="40" y="326" width="560" height="136" rx="28" fill="${ready ? "#d2f66a" : "#232620"}"/>
      ${text(64, 369, 19, ready ? "#394126" : "#acb0a4", hint)}
      ${text(64, 422, 36, ready ? "#141613" : "#f3f4eb", estimate)}
      ${order.items.slice(0, 2).map((item, i) => text(40, 517 + i * 38, 23, "#f3f4eb", `${short(item.name, 32)} × ${item.qty}`)).join("")}
      ${order.items.length > 2 ? text(40, 590, 18, "#acb0a4", `Ещё позиций: ${order.items.length - 2}`) : ""}
      <path d="M40 620H600" stroke="#363a31" stroke-width="2" stroke-dasharray="6 6"/>
      ${text(40, 666, 20, "#acb0a4", demo ? "Без оплаты и выдачи" : "При получении")}
      <text x="600" y="666" text-anchor="end" font-size="28" fill="#f3f4eb">${escape(rub(order.total))}</text>
      <rect x="0" y="708" width="640" height="112" rx="30" fill="#232620"/>
      <rect x="0" y="770" width="640" height="50" fill="#232620"/>
      ${text(40, 756, 23, "#f3f4eb", "Рамус Молл")}
      ${text(40, 790, 18, "#acb0a4", "BB SHOP · рядом с DDX")}
    </g>
  </svg>`;
}

export async function renderOrderCard(order: Order, demo: boolean) {
  const font = Uint8Array.from(atob(fontBase64), (char) => char.charCodeAt(0));
  const renderer = await Resvg.async(orderCardSvg(order, demo), {
    font: { fontBuffers: [font], defaultFontFamily: "Noto Sans", loadSystemFonts: false },
  });
  try {
    const image = renderer.render();
    try { return image.asPng().slice(); }
    finally { image.free(); }
  } finally { renderer.free(); }
}
