import { z } from "zod";
export type Macro = {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
};
export type Food = Macro & {
  id: string;
  name: string;
  category: string;
  size: number;
  unit: string;
  price: number;
  prepMin: number;
  prepMax: number;
  composition: string;
  allergens: string;
  available: boolean;
  version: number;
};
export type Ingredient = Omit<
  Food,
  "category" | "kcal" | "prepMin" | "prepMax" | "composition"
> & { group: string };
export const selection = z.object({
  size: z.union([z.literal(350), z.literal(450)]),
  ids: z.array(z.string().max(48)).min(1).max(6),
});
export type Mix = z.infer<typeof selection>;
export const cartLine = z.object({
  id: z.string().max(80),
  qty: z.number().int().min(1).max(10),
  mix: selection.optional(),
  price: z.number().int().nonnegative(),
});
export type Line = z.infer<typeof cartLine>;
export type Snapshot = Food & { qty: number; mix?: Mix };
export const groups = ["Основа", "Белок", "Фрукты", "Добавка"];
export const presets = [
  { name: "Berry Lift", ids: ["yogurt", "whey-vanilla", "blueberry"] },
  { name: "Tropical Flow", ids: ["oat", "mango", "banana"] },
  { name: "Choco Power", ids: ["milk", "whey-choco", "banana", "cocoa"] },
];
export function calculateMix(m: Mix, all: Ingredient[]): Food {
  selection.parse(m);
  const parts = m.ids.map((id) => all.find((x) => x.id === id));
  if (parts.some((x) => !x?.available) || new Set(m.ids).size !== m.ids.length)
    throw Error("Проверьте наличие и состав ингредиентов");
  const chosen = parts as Ingredient[];
  const counts = groups.map((g) => chosen.filter((i) => i.group === g).length);
  if (counts[0] !== 1 || counts[1] > 1 || counts[2] > 2 || counts[3] > 2)
    throw Error("Выберите одну основу, до двух фруктов и добавок");
  let price = m.size === 350 ? 14900 : 17900,
    protein = 0,
    fat = 0,
    carbs = 0;
  const comp = chosen.map((i) => {
    const scale = i.group === "Основа" && m.size === 450 ? 1.5 : 1;
    price += Math.round(i.price * scale);
    protein += i.protein * scale;
    fat += i.fat * scale;
    carbs += i.carbs * scale;
    return i.name + " " + i.size * scale + " " + i.unit;
  });
  const extra = Math.max(0, counts[2] + counts[3] - 2);
  return {
    id: "mix",
    name: "Авторский микс",
    category: "Mix Lab",
    kcal: protein * 4 + fat * 9 + carbs * 4,
    protein,
    fat,
    carbs,
    price,
    size: m.size,
    unit: "мл",
    composition: comp.join(", "),
    allergens: [
      ...new Set(chosen.map((i) => i.allergens).filter((s) => s !== "—")),
    ].join(", "),
    available: true,
    version: 1,
    prepMin: 4 + extra,
    prepMax: 6 + extra,
  };
}
export const goals = [
  "Поддерживать форму",
  "Набрать мышечную массу",
  "Снизить вес",
  "Просто вкусно поесть",
];
export const profileSchema = z.object({
  adult: z.boolean(),
  consent: z.literal(true),
  age: z.number().int().min(1).max(110).optional(),
  height: z.number().min(100).max(240).optional(),
  weight: z.number().min(35).max(250).optional(),
  formula: z.enum(["", "+5", "-161"]),
  activity: z.enum(["1.2", "1.5", "1.7"]),
  goal: z.string().max(80),
  exclude: z.string().max(200),
  favorite: z.string().max(60),
  targets: z
    .partialRecord(
      z.enum(["kcal", "protein", "fat", "carbs", "water"]),
      z.number().positive().max(10000),
    )
    .optional(),
});
export type Profile = z.infer<typeof profileSchema>;
export function maintenance(p?: Profile) {
  if (!p?.adult || !p.age || p.age < 18 || !p.height || !p.weight || !p.formula)
    return null;
  return (
    Math.round(
      ((10 * p.weight + 6.25 * p.height - 5 * p.age + Number(p.formula)) *
        Number(p.activity)) /
        50,
    ) * 50
  );
}
export const stages = [
  "Без тренировки",
  "До тренировки",
  "Во время",
  "После тренировки",
];
export const types = ["Силовая", "Кардио", "Смешанная", "Лёгкая"];
export type Workout = {
  stage: string;
  type: string;
  duration: string;
  intensity: string;
  minutes: string;
};
export function rankFood(foods: Food[], w: Workout, p?: Profile) {
  const exclusions = (p?.exclude || "")
    .toLowerCase()
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  return foods
    .filter(
      (f) =>
        f.available &&
        !exclusions.some(
          (e) =>
            (f.composition + " " + f.allergens).toLowerCase().includes(e) ||
            /провер/.test(f.allergens),
        ),
    )
    .map((f) => {
      let score = 0,
        reason = f.composition;
      if (w.stage === stages[2]) {
        score =
          f.id === "water"
            ? 6
            : w.duration === "Более 60 мин" && f.id === "electrolyte-lemon"
              ? 4
              : f.unit === "г"
                ? -3
                : 0;
        reason =
          f.id === "water" ? "Вода для перерыва в тренировке" : f.composition;
      }
      if (w.stage === stages[3]) {
        score =
          w.type === "Кардио"
            ? (f.carbs >= 20 ? 3 : 0) +
              (f.id === "water" ? 2 : 0) +
              (f.protein >= 20 ? 1 : 0)
            : (f.protein >= 20 ? 3 : 0) + (f.carbs >= 20 ? 1 : 0);
        reason =
          w.type === "Кардио"
            ? f.carbs + " г углеводов на порцию"
            : f.protein + " г белка на порцию";
      }
      if (w.stage === stages[1]) {
        const soon = w.minutes !== "" && Number(w.minutes) <= 30;
        score =
          (f.carbs >= 20 ? 2 : 0) +
          (f.size <= 150 ? 2 : 0) -
          (f.fat >= 12 ? (soon ? 3 : 2) : 0) +
          (w.type === "Кардио" && f.id === "water" ? 2 : 0);
        reason =
          f.size <= 150
            ? "Компактная порция"
            : f.carbs + " г углеводов на порцию";
      }
      if (["Смешанная", "Лёгкая"].includes(w.type) && w.stage !== stages[2])
        score *= 0.25;
      if (p?.favorite === f.category) score += 0.4;
      if (p?.adult && (p.age ?? 0) >= 18)
        score +=
          p.goal === goals[1]
            ? f.protein / 200
            : p.goal === goals[2]
              ? -f.kcal / 5000
              : 0;
      return { f, score, reason };
    })
    .sort((a, b) => b.score - a.score);
}
export const transitions: Record<string, string[]> = {
  pending: ["accepted", "rejected", "cancelled"],
  accepted: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["completed", "not_collected"],
};
export const statuses: Record<string, string> = {
  pending: "Ждём подтверждения",
  accepted: "Принят",
  preparing: "Готовим",
  ready: "Можно забрать",
  completed: "Выдан",
  cancelled: "Отменён",
  rejected: "Отклонён",
  not_collected: "Не забрали",
};
export const dateKey = (t = Date.now()) =>
  new Date(t + 10800000).toISOString().slice(0, 10);
export const time = (t: number) =>
  new Intl.DateTimeFormat("ru", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Moscow",
  }).format(t);
export const rub = (n: number) =>
  new Intl.NumberFormat("ru", { maximumFractionDigits: 2 }).format(n / 100) +
  " ₽";
export type Order = {
  id: string;
  num: number;
  status: string;
  version: number;
  eta: number;
  early: number;
  start: number;
  requested: number | null;
  created: number;
  total: number;
  items: Snapshot[];
  note: string;
  reason: string;
};
export const numberLabel = (n: number) => "BB-" + String(n).padStart(3, "0");
