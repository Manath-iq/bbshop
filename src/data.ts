import { useQuery, QueryClient } from "@tanstack/react-query";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { haptic } from "./haptics";
import {
  dateKey,
  stages,
  types,
  type Food,
  type Ingredient,
  type Line,
  type Order,
  type Profile,
  type Workout,
} from "../shared/domain";
type Tg = {
  initData: string;
  ready(): void;
  expand(): void;
  requestFullscreen?(): void;
  isVersionAtLeast?(s: string): boolean;
  safeAreaInset?: { top: number; bottom: number };
  contentSafeAreaInset?: { top: number; bottom: number };
  viewportHeight?: number;
  disableVerticalSwipes?(): void;
  offEvent?(s: string, f: () => void): void;
  onEvent?(s: string, f: () => void): void;
  BackButton: {
    show(): void;
    hide(): void;
    onClick(f: () => void): void;
    offClick(f: () => void): void;
  };
  HapticFeedback?: {
    selectionChanged(): void;
    impactOccurred?(style: "light" | "medium" | "heavy" | "rigid" | "soft"): void;
    notificationOccurred?(type: "success" | "error" | "warning"): void;
  };
  requestWriteAccess?(f: (v: boolean) => void): void;
  initDataUnsafe?: { start_param?: string };
};
declare global {
  interface Window {
    Telegram?: { WebApp: Tg };
  }
}
export const tg = () => window.Telegram?.WebApp;
export const qc = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15000 } },
});
export async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
  headers?: Record<string, string>,
  retry = true,
): Promise<T> {
  const r = await fetch("/api" + path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (
    r.status === 401 &&
    retry &&
    !path.startsWith("/auth/") &&
    path !== "/me" &&
    !path.startsWith("/staff")
  ) {
    await authenticate();
    return api(path, method, data, headers, false);
  }
  if (!r.ok) {
    const v = (await r.json()) as { error?: { message: string } };
    throw Error(v.error?.message || "Проверьте соединение");
  }
  const result = (await r.json()) as T;
  if (method !== "GET" && /^(\/orders$|\/orders\/[^/]+\/cancel$|\/staff\/orders\/[^/]+\/(transition|eta)$|\/profile$|\/nutrition\/entries(?:\/[^/]+)?$|\/hydration\/entries(?:\/[^/]+)?$|\/recipes(?:\/[^/]+)?$)/.test(path)) haptic("success");
  return result;
}
type User = { role: string; name: string; demo: boolean; username?: string; photoUrl?: string };
let auth: Promise<User> | undefined;
function authenticate() {
  if (!auth)
    auth = (async () => {
      const { demo } = await api<{ demo: boolean }>("/config");
      if (
        (!demo ||
          /tgWebApp(?:Data|Platform|Version)=/.test(location.hash) ||
          sessionStorage.getItem("bb-tg") === "1") &&
        !tg()
      ) {
        await new Promise<void>((ok, err) => {
          const s = document.createElement("script");
          s.src = "https://telegram.org/js/telegram-web-app.js";
          s.onload = () => {
            if (tg()?.initData) sessionStorage.setItem("bb-tg", "1");
            ok();
          };
          s.onerror = () => err(Error("Не удалось подключиться к Telegram"));
          document.head.appendChild(s);
        });
      }
      if (tg()?.initData || !demo)
        return api<User>("/auth/telegram", "POST", { initData: tg()?.initData });
      return api<User>("/auth/demo", "POST", {});
    })().finally(() => {
      auth = undefined;
    });
  return auth;
}
export const boot = authenticate;
export function useData<T>(path: string, interval?: number, enabled = true) {
  return useQuery({
    queryKey: [path],
    queryFn: () => api<T>(path),
    refetchInterval: interval,
    enabled,
    throwOnError: true,
  });
}
export const useFoods = () => useData<Food[]>("/catalog");
export const useIngredients = () => useData<Ingredient[]>("/mix/config");
export const useProfile = () => useData<Profile | null>("/profile");
export const useOrders = (staff = false) =>
  useData<Order[]>(staff ? "/staff/orders" : "/orders", staff ? 6000 : 16000);
export const refresh = () => qc.invalidateQueries();
export type CartItem = Line & { name: string };
export const cartKey = (x: Line) => x.id + ":" + JSON.stringify(x.mix ?? null);
export const useCart = create<{
  items: CartItem[];
  set: (items: CartItem[]) => void;
  add: (x: CartItem) => void;
}>()(
  persist(
    (set, get) => ({
      items: [],
      set: (items) => set({ items }),
      add: (x) => {
        const items = get().items.slice(),
          idx = items.findIndex((i) => cartKey(i) === cartKey(x));
        if (idx >= 0) {
          if (items[idx].qty + x.qty > 10)
            throw Error("Максимум 10 порций одной позиции");
          items[idx] = { ...x, qty: items[idx].qty + x.qty };
        } else {
          if (items.length >= 20) throw Error("Максимум 20 позиций");
          items.push(x);
        }
        set({ items });
      },
    }),
    { name: "bb-cart-v1" },
  ),
);
export const defaultWorkout: Workout = {
  stage: stages[0],
  type: types[0],
  duration: "До 30 мин",
  intensity: "Обычная",
  minutes: "",
};
export const useWorkout = create<{
  day: string;
  value: Workout;
  save: (value: Workout) => void;
}>()(
  persist(
    (set) => ({
      day: "",
      value: defaultWorkout,
      save: (value) => set({ value, day: dateKey() }),
    }),
    { name: "bb-training" },
  ),
);
export function useCurrentWorkout() {
  const w = useWorkout();
  return w.day === dateKey() ? w.value : defaultWorkout;
}
export const useNotice = create<{ msg: string; show: (msg: string) => void }>(
  (set) => ({ msg: "", show: (msg) => set({ msg }) }),
);

// Older menu snapshots retain the original editorial wording in D1.
export const ingredientText = (text: string) =>
  text
    .replace("демонстрационная электролитная смесь", "электролитная смесь")
    .replace("демонстрационный батончик", "протеиновый батончик");
