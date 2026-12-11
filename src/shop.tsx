import { useState, type CSSProperties } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowUpRight,
  ArrowRight,
  SlidersHorizontal,
  Search,
  Activity,
  Plus,
  Minus,
  X,
  FlaskConical,
  ChevronDown,
  Leaf,
  Clock3,
} from "lucide-react";
import {
  ingredientText,
  useFoods,
  useProfile,
  useCurrentWorkout,
  useOrders,
  useCart,
  useNotice,
} from "./data";
import {
  Card,
  Sheet,
  Section,
  Macros,
  Head,
  Chips,
  picture,
  Empty,
} from "./ui";
import {
  rankFood,
  statuses,
  numberLabel,
  time,
  rub,
  stages,
  type Food,
} from "../shared/domain";
const cats = ["Все", "Протеин", "Смузи", "Напитки", "Перекусы", "Еда"];
export function Home({ name, username, photoUrl }: { name: string; username?: string; photoUrl?: string }) {
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const foods = useFoods().data ?? [],
    orders = useOrders().data ?? [],
    p = useProfile().data,
    w = useCurrentWorkout(),
    rank = rankFood(foods, w, p ?? undefined);
  const active = orders.find((o) =>
    ["pending", "accepted", "preparing", "ready"].includes(o.status),
  );
  return (
    <>
      <header className="homehead">
        <div className="brand">
          <i>BB</i> SHOP<span>®</span>
        </div>
        <Link className="profile-chip" to="/profile" aria-label={"Профиль: " + (username || name)}>
          {photoUrl && failedPhoto !== photoUrl
            ? <img src={photoUrl} width={30} height={30} alt="" referrerPolicy="no-referrer" onError={() => setFailedPhoto(photoUrl)} />
            : <span className="profile-avatar" aria-hidden="true">{Array.from(name.trim())[0]?.toUpperCase() || "Г"}</span>}
          <span className="profile-name">{username ? "@" + username : name}</span>
        </Link>
      </header>
      {active && (
        <Link className="ticket active-order" to={"/orders/" + active.id}>
          <b>
            {numberLabel(active.num)} · {statuses[active.status]}
          </b>
          <span className="active-order-time">{active.status === "ready" ? "Забрать" : `≈ ${time(active.eta)}`}</span>
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
      )}
      <Link className="hero" to="/mix">
        <div className="herotag">
          <FlaskConical size={13} /> Конструктор коктейлей
        </div>
        <div className="herocopy">
          <h1>
            Mix
            <br />
            <i>Lab.</i>
          </h1>
          <p>350 или 450 мл</p>
        </div>
        <span className="herofoot">
          Собрать микс <ArrowUpRight size={17} />
        </span>
      </Link>
      <Link className="workticket" to="/workout">
        <Activity size={26} />
        <div>
          <b>Workout Mode</b>
          <small>
            {w.stage === stages[0]
              ? "Подбор по тренировке"
              : w.stage + " · " + w.type}
          </small>
        </div>
        <ArrowUpRight />
      </Link>
      <Section
        title={w.stage === stages[0] ? "Выбор бара" : "Для тренировки"}
        to="/menu"
      />
      <div className="grid">
        {rank.slice(0, 4).map(({ f, reason }) => (
          <Card
            key={f.id}
            f={f}
            reason={w.stage === stages[0] ? undefined : reason}
          />
        ))}
      </div>
      <Section title="Категории" />
      <div className="chips">
        {cats.slice(1).map((s) => (
          <Link key={s} to={"/menu?category=" + s}>
            {s}
          </Link>
        ))}
      </div>
      <Link className="panel linkrow" to="/menu?pickup=planned">
        Заказать к концу тренировки <ArrowRight />
      </Link>
      <Link className="panel linkrow" to="/nutrition">
        Дневник питания <ArrowRight />
      </Link>
      {orders[0] && (
        <Link className="panel linkrow" to={"/orders/" + orders[0].id}>
          Повторить прошлый заказ <ArrowRight />
        </Link>
      )}
    </>
  );
}
export function Menu() {
  const [params] = useSearchParams(),
    [cat, setCat] = useState(params.get("category") || "Все"),
    [search, setSearch] = useState(""),
    [sheet, setSheet] = useState(false),
    [available, setAvailable] = useState(false),
    [milk, setMilk] = useState(false),
    [coffee, setCoffee] = useState(false),
    [max, setMax] = useState(""),
    [min, setMin] = useState(""),
    [sort, setSort] = useState("По меню"),
    [work, setWork] = useState(params.has("workout"));
  const foods = useFoods().data ?? [],
    w = useCurrentWorkout(),
    p = useProfile().data;
  const list = (
    work ? rankFood(foods, w, p ?? undefined).map((v) => v.f) : foods
  ).filter(
    (f) =>
      (cat === "Все" || cat === f.category) &&
      (!available || f.available) &&
      (!max || f.price <= +max * 100) &&
      (!min || f.price >= +min * 100) &&
      (!milk ||
        !/(молоко|йогурт|сыворот|проверить соус|демонстрационный батончик)/i.test(
          f.composition + " " + f.allergens,
        )) &&
      (!coffee || !/(кофе|какао|батончик)/i.test(f.composition)) &&
      (f.name + " " + f.composition)
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  if (sort !== "По меню")
    list.sort((a, b) =>
      sort === "По цене"
        ? a.price - b.price
        : sort === "По белку"
          ? b.protein - a.protein
          : a.kcal - b.kcal,
    );
  return (
    <>
      <Head title="Меню бара" eyebrow="BB SHOP / КАТАЛОГ" />
      <div className="search">
        <Search />
        <input
          placeholder="Название или ингредиент"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button aria-label="Фильтры" onClick={() => setSheet(true)}>
          <SlidersHorizontal />
        </button>
      </div>
      <Chips values={cats} value={cat} onChange={setCat} />
      <div className="section row">
        <h2>{cat === "Все" ? "Всё меню" : cat}</h2>
        <small>{list.length} поз.</small>
      </div>
      <div className="grid">
        {list.map((f) => (
          <Card key={f.id} f={f} />
        ))}
      </div>
      {!list.length && (
        <Empty>По заданным условиям ничего нет. Измените фильтры.</Empty>
      )}
      <Sheet title="Фильтры" open={sheet} close={() => setSheet(false)}>
        {[
          [available, setAvailable, "В наличии"],
          [milk, setMilk, "Без молочных ингредиентов"],
          [coffee, setCoffee, "Без кофеина"],
          [work, setWork, "Под мою тренировку"],
        ].map(([v, set, label]) => (
          <label className="check" key={String(label)}>
            <input
              type="checkbox"
              checked={Boolean(v)}
              onChange={(e) => (set as (v: boolean) => void)(e.target.checked)}
            />
            {String(label)}
          </label>
        ))}
        <div className="two">
          <label>
            От, ₽
            <input
              type="number"
              value={min}
              onChange={(e) => setMin(e.target.value)}
            />
          </label>
          <label>
            До, ₽
            <input
              type="number"
              value={max}
              onChange={(e) => setMax(e.target.value)}
            />
          </label>
        </div>
        <Chips
          values={["По меню", "По цене", "По белку", "По калориям"]}
          value={sort}
          onChange={setSort}
        />
        <button
          className="soft"
          onClick={() => {
            setCat("Все");
            setSearch("");
            setCoffee(false);
            setMilk(false);
            setAvailable(false);
            setWork(false);
            setMax("");
            setMin("");
            setSort("По меню");
          }}
        >
          Сбросить
        </button>
        <button className="cta" onClick={() => setSheet(false)}>
          Показать · {list.length}
        </button>
      </Sheet>
    </>
  );
}
export function Product() {
  const { slug } = useParams(),
    foods = useFoods().data ?? [],
    f = foods.find((f) => f.id === slug);
  return f ? (
    <Detail key={f.id} f={f} foods={foods} />
  ) : (
    <Empty>
      Позиция не найдена. <Link to="/menu">К меню</Link>
    </Empty>
  );
}
const sceneColors: Record<string, string> = {
  "vanilla-pro": "#573015",
  "choco-banana": "#88482d",
  "berry-pro": "#a04863",
  "plant-power": "#656e4f",
  "mango-flow": "#b9661c",
  "green-fresh": "#737c26",
  "berry-smoothie": "#795878",
  "electrolyte-lemon": "#ac903d",
  water: "#47647e",
  espresso: "#794922",
  "iced-latte": "#996345",
  "protein-bar": "#8a6443",
  "yogurt-bowl": "#856b88",
  "chicken-wrap": "#697541",
  "peanut-oats": "#91724e",
  banana: "#a76c28",
};
function Detail({ f, foods }: { f: Food; foods: Food[] }) {
  const [sheet, set] = useState(false),
    [portion, setPortion] = useState(false),
    [per, setPer] = useState(false),
    [qty, setQty] = useState(1),
    [added, setAdded] = useState(false),
    nav = useNavigate(),
    add = useCart((s) => s.add),
    show = useNotice((s) => s.show),
    w = useCurrentWorkout(),
    p = useProfile().data;
  return (
    <div
      className="productstage"
      style={
        { "--product-tone": sceneColors[f.id] ?? "#64523b" } as CSSProperties
      }
    >
      <header className="producthead">
        <h1>{f.name}</h1>
        <button
          className="icon"
          aria-label="Закрыть"
          onClick={() => nav("/menu")}
        >
          <X size={20} />
        </button>
        <Macros food={f} factor={per ? 100 / f.size : 1} />
        <button className="product-composition" onClick={() => set(true)}>
          Состав <ChevronDown size={14} />
        </button>
      </header>
      <div
        className={
          "product-shot" + (f.id === "vanilla-pro" ? " portrait-shot" : "")
        }
      >
        <img
          width={f.id === "vanilla-pro" ? 900 : 314}
          height={f.id === "vanilla-pro" ? 1350 : 314}
          fetchPriority="high"
          src={
            f.id === "vanilla-pro"
              ? "/images/vanilla-detail.webp"
              : picture(f.id)
          }
          alt={f.name}
        />
      </div>
      <div className="stagebottom">
        <div className="recipe-strip" aria-label="Ингредиенты">
          {ingredientText(f.composition)
            .split(", ")
            .map((label) => {
              const key =
                label === "ваниль"
                  ? "vanilla"
                  : /молоко/.test(label)
                    ? "milk"
                    : /банан/.test(label)
                      ? "banana"
                      : /ягод/.test(label)
                        ? "blueberry"
                        : /какао/.test(label)
                          ? "cocoa"
                          : /сывороточ/.test(label)
                            ? "whey-vanilla"
                            : /йогурт/.test(label)
                              ? "yogurt"
                              : /овсян/.test(label)
                                ? "oat"
                                : /манго/.test(label)
                                  ? "mango"
                                  : /горох/.test(label)
                                    ? "pea"
                                    : label === "вода"
                                      ? "water"
                                      : "";
              return (
                <button key={label} onClick={() => set(true)}>
                  {key ? (
                    <img src={"/images/i-" + key + ".webp"} alt="" />
                  ) : (
                    <Leaf size={21} aria-hidden="true" />
                  )}
                  <span>{label}</span>
                </button>
              );
            })}
        </div>
        <div className="buy">
          <button
            className="portion-pill"
            aria-label="Порция и количество"
            onClick={() => setPortion(true)}
          >
            {qty > 1 && qty + " × "}
            {f.size} {f.unit} <ChevronDown size={14} />
          </button>
          <button
            className="cta"
            disabled={!f.available}
            onClick={() => {
              if (added) {
                nav("/cart");
                return;
              }
              try {
                add({ id: f.id, qty, name: f.name, price: f.price });
                setAdded(true);
                show("Добавлено в корзину");
              } catch (e) {
                show(String(e));
              }
            }}
          >
            {!added && f.available && <Plus size={19} />}
            {!f.available
              ? "Нет в наличии"
              : added
                ? "В корзину"
                : rub(f.price * qty)}
          </button>
        </div>
      </div>
      <Sheet
        open={portion}
        close={() => setPortion(false)}
        title="Порция и количество"
      >
        <div className="row">
          <strong>
            {f.size} {f.unit} · {rub(f.price)}
          </strong>{" "}
          <div className="step">
            <button
              aria-label="Уменьшить"
              disabled={qty <= 1}
              onClick={() => {
                setQty(qty - 1);
                setAdded(false);
              }}
            >
              <Minus />
            </button>
            {qty}
            <button
              aria-label="Увеличить"
              disabled={qty >= 10}
              onClick={() => {
                setQty(qty + 1);
                setAdded(false);
              }}
            >
              <Plus />
            </button>
          </div>
        </div>
        <button className="cta" onClick={() => setPortion(false)}>
          Готово
        </button>
      </Sheet>
      <Sheet open={sheet} close={() => set(false)} title={f.name}>
        <p className="muted">
          <Clock3 size={14} /> {f.prepMin}–{f.prepMax} мин · {f.category}
        </p>
        <p>{ingredientText(f.composition)}</p>
        <small>Аллергены и особенности</small>
        <p>
          {f.allergens || "Известные аллергены не указаны"}. Возможные следы не
          подтверждены.
        </p>
        <Chips
          values={["На порцию", "На 100 " + f.unit]}
          value={per ? "На 100 " + f.unit : "На порцию"}
          onChange={(s) => setPer(s !== "На порцию")}
        />
        <Macros food={f} factor={per ? 100 / f.size : 1} />
        {w.stage !== stages[0] && (
          <p>
            {ingredientText(rankFood([f], w, p ?? undefined)[0]?.reason ?? "")}
          </p>
        )}
        <Section title="Ещё из меню" />
        <div className="chips">
          {foods
            .filter(
              (x) => x.available && x.category === f.category && x.id !== f.id,
            )
            .map((x) => (
              <Link to={"/menu/" + x.id} key={x.id}>
                {x.name}
              </Link>
            ))}
        </div>
      </Sheet>
    </div>
  );
}
