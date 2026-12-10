import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import {
  Plus,
  Check,
  Ellipsis,
  X,
  RotateCcw,
  ArrowUpRight,
} from "lucide-react";
import {
  calculateMix,
  groups,
  presets,
  rub,
  type Mix,
  type Food,
} from "../shared/domain";
import {
  useIngredients,
  useCart,
  useData,
  api,
  refresh,
  useNotice,
} from "./data";
import { Action, Sheet, Macros, Ticker } from "./ui";
type Recipe = { id: string; name: string; mix: Mix };
const colors: Record<string, string> = {
  milk: "#efdbb7",
  oat: "#d9ae77",
  yogurt: "#f4e3c9",
  water: "#c0dcd7",
  "whey-choco": "#9b6343",
  cocoa: "#815438",
  blueberry: "#986996",
  strawberry: "#e0909c",
  mango: "#f7b341",
  banana: "#e6c982",
  peanut: "#ce9b66",
};
export function Mixer() {
  const ingredients = useIngredients().data ?? [],
    cart = useCart(),
    [params] = useSearchParams(),
    edit = params.has("edit") ? Number(params.get("edit")) : -1,
    nav = useNavigate(),
    show = useNotice((s) => s.show);
  const [mix, set] = useState<Mix>(
      cart.items[edit]?.mix ?? { size: 350, ids: [] },
    ),
    [panel, open] = useState(""),
    [name, setName] = useState(""),
    [rid, setRid] = useState("");
  const recipes = useData<Recipe[]>("/recipes").data ?? [];
  let preview: Food | undefined;
  try {
    preview = calculateMix(mix, ingredients);
  } catch {
    /* incomplete selection */
  }
  const picked = ingredients.filter((i) => mix.ids.includes(i.id)),
    palette = mix.ids.filter((k) => colors[k]).map((k) => colors[k]),
    color = palette.at(-1) || "#d9a276";
  const choose = (id: string) => {
    const item = ingredients.find((i) => i.id === id)!,
      group = picked.filter((i) => i.group === item.group),
      limit = ["Основа", "Белок"].includes(item.group) ? 1 : 2;
    if (mix.ids.includes(id)) {
      set({ ...mix, ids: mix.ids.filter((k) => k !== id) });
      return;
    }
    if (limit === 2 && group.length === 2) {
      show("В группе можно выбрать две позиции");
      return;
    }
    set({
      ...mix,
      ids: [
        ...mix.ids.filter((k) => limit !== 1 || !group.some((i) => i.id === k)),
        id,
      ],
    });
  };
  return (
    <div className="mixstage">
      <header className="mixhead">
        <button
          className="icon"
          aria-label="Рецепты"
          onClick={() => open("Рецепты")}
        >
          <Ellipsis />
        </button>
        <h1>Mix Lab</h1>
        <button
          className="icon"
          aria-label="Закрыть конструктор"
          onClick={() => (history.state?.idx > 0 ? nav(-1) : nav("/"))}
        >
          <X />
        </button>
      </header>
      <Macros food={preview ?? { kcal: 0, protein: 0, fat: 0, carbs: 0 }} />
      <div className="glassarea">
        <motion.div
          className="tumbler"
          animate={{ scale: mix.size === 350 ? 0.96 : 1 }}
        >
          <div className="liquidmask">
            <motion.div
              className="liquid"
              animate={{
                height: mix.ids.length ? 48 + mix.ids.length * 7 + "%" : "0%",
                backgroundColor: color,
              }}
            />
          </div>
          <img src="/images/glass.webp" alt="Стакан для вашей смеси" />
        </motion.div>
        {picked.length > 0 && (
          <button className="mixdetails" onClick={() => open("Состав")}>
            Состав <ArrowUpRight size={14} />
          </button>
        )}
      </div>
      <div className="mixcontrols">
        <div className="ingredientrail">
          {groups.map((g) => {
            const x = picked.filter((i) => i.group === g);
            return (
              <button key={g} onClick={() => open(g)}>
                {x[0] ? (
                  <img src={"/images/i-" + x[0].id + ".webp"} alt="" />
                ) : (
                  <span>
                    <Plus size={19} />
                  </span>
                )}
                <b>{g}</b>
                <small>
                  {x.length ? x.map((i) => i.name).join(", ") : "Выбрать"}
                </small>
              </button>
            );
          })}
        </div>
        <div className="buy">
          <div className="mixsizes" role="group" aria-label="Объём">
            {([350, 450] as const).map((size) => (
              <button
                key={size}
                aria-label={size + " мл"}
                aria-pressed={mix.size === size}
                onClick={() => set({ ...mix, size })}
              >
                {mix.size === size && (
                  <motion.i
                    layoutId="mix-volume"
                    transition={{ type: "spring", duration: 0.3, bounce: 0 }}
                  />
                )}
                <strong>{size}</strong>
                <small>мл</small>
              </button>
            ))}
          </div>
          <Action
            disabled={!preview}
            run={async () => {
              const f = await api<Food>("/mix/quote", "POST", mix),
                line = {
                  id: "mix",
                  qty: cart.items[edit]?.qty ?? 1,
                  price: f.price,
                  name: f.name,
                  mix: { ...mix, ids: [...mix.ids].sort() },
                };
              if (edit >= 0 && cart.items[edit])
                cart.set(cart.items.map((x, i) => (i === edit ? line : x)));
              else cart.add(line);
              show("Микс в корзине");
              nav("/cart");
            }}
          >
            <span>
              <Ticker value={(preview?.price ?? 0) / 100} /> ₽
            </span>{" "}
            <Plus size={20} />
          </Action>
        </div>
      </div>
      <Sheet open={!!panel} close={() => open("")} title={panel}>
        {groups.includes(panel) ? (
          <>
            <div className="choices">
              {ingredients
                .filter((i) => i.group === panel)
                .map((i) => (
                  <button
                    key={i.id}
                    disabled={!i.available}
                    aria-pressed={mix.ids.includes(i.id)}
                    onClick={() => choose(i.id)}
                  >
                    <img src={"/images/i-" + i.id + ".webp"} alt="" />
                    <span>
                      <b>{i.name}</b>
                      <small>
                        {i.size *
                          (i.group === "Основа" && mix.size === 450
                            ? 1.5
                            : 1)}{" "}
                        {i.unit} ·{" "}
                        {rub(
                          i.price *
                            (i.group === "Основа" && mix.size === 450
                              ? 1.5
                              : 1),
                        )}
                      </small>
                    </span>
                    {mix.ids.includes(i.id) ? <Check /> : <Plus />}
                  </button>
                ))}
            </div>
            <button className="cta" onClick={() => open("")}>
              Готово
            </button>
          </>
        ) : panel === "Состав" ? (
          <>
            <p>{preview?.composition || "Начните с основы"}.</p>
            <p>
              Аллергены · {preview?.allergens || "не указаны"}. Возможны следы.
            </p>
            {preview && (
              <p>
                {preview.prepMin}–{preview.prepMax} мин · {rub(preview.price)}
              </p>
            )}
            <button
              disabled={!preview}
              className="cta"
              onClick={() => open("Сохранить рецепт")}
            >
              Сохранить рецепт
            </button>
          </>
        ) : panel === "Сохранить рецепт" ? (
          <>
            <label>
              Название
              <input
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <Action
              disabled={!name.trim()}
              run={async () => {
                await api(
                  "/recipes" + (rid ? "/" + rid : ""),
                  rid ? "PATCH" : "POST",
                  { name, mix },
                );
                await refresh();
                open("");
                show("Рецепт сохранён");
              }}
            >
              Сохранить
            </Action>
          </>
        ) : (
          <>
            {picked.length > 0 && (
              <button
                className="soft"
                onClick={() => {
                  set({ size: 350, ids: [] });
                  setName("");
                  setRid("");
                  open("");
                }}
              >
                <RotateCcw size={15} /> Сбросить рецепт
              </button>
            )}
            <div className="choices">
              {presets.map((p, i) => (
                <button
                  key={p.name}
                  onClick={() => {
                    set({ size: mix.size, ids: p.ids });
                    setRid("");
                    setName("");
                    open("");
                  }}
                >
                  <img
                    src={
                      "/images/" +
                      ["berry-pro", "mango-flow", "choco-banana"][i] +
                      ".webp"
                    }
                    alt=""
                  />
                  {p.name}
                  <ArrowUpRight />
                </button>
              ))}
            </div>
            {recipes.map((r) => (
              <div key={r.id} className="row">
                <button
                  className="soft"
                  onClick={() => {
                    set(r.mix);
                    setName(r.name);
                    setRid(r.id);
                    open("");
                  }}
                >
                  {r.name}
                </button>
                <Action
                  className="soft"
                  run={async () => {
                    await api("/recipes/" + r.id, "DELETE");
                    await refresh();
                    if (rid === r.id) setRid("");
                  }}
                >
                  Удалить
                </Action>
              </div>
            ))}
            <button
              className="cta"
              disabled={!preview}
              onClick={() => open("Сохранить рецепт")}
            >
              Сохранить текущий
            </button>
            <Link className="smalllink" to="/menu">
              Перейти в меню
            </Link>
          </>
        )}
      </Sheet>
    </div>
  );
}
