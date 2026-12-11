import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  Clock3,
  MapPin,
  Minus,
  Plus,
  Trash2,
} from "lucide-react";
import {
  ingredientText,
  api,
  useCart,
  useOrders,
  useData,
  refresh,
  useNotice,
  tg,
} from "./data";
import {
  Action,
  Chips,
  Empty,
  Head,
  Macros,
  Section,
  Sheet,
  picture,
  macroKeys,
} from "./ui";
import {
  dateKey,
  numberLabel,
  rub,
  time,
  statuses,
  type Snapshot,
  type Order,
  type Macro,
} from "../shared/domain";
type Quote = {
  items: Snapshot[];
  slots: number[];
  asap: number;
  eta: number;
  early: number;
  quote: string;
  expires: number;
  total: number;
  changed: boolean;
};
export type Details = Order & {
  events: { status: string; reason: string; at: number }[];
  notifications: { id: number; state: string }[];
  widget: { state: string } | null;
};
export function Basket({
  checkout = false,
  trial = false,
}: {
  checkout?: boolean;
  trial?: boolean;
}) {
  const cart = useCart(),
    nav = useNavigate(),
    [requested, setTime] = useState<number | null>(null),
    [scheduled, plan] = useState(sessionStorage.getItem("bb-planned") === "1"),
    [note, setNote] = useState(sessionStorage.getItem("bb-note") || ""),
    [notify, setNotify] = useState(sessionStorage.getItem("bb-notify") !== "0"),
    [review, setReview] = useState(""),
    cached = useRef<{
      key: string;
      payload: object;
      fingerprint: string;
    } | null>(null);
  const lines = cart.items.map(({ id, qty, mix, price }) => ({
      id,
      qty,
      mix,
      price,
    })),
    draft = { lines, requested: scheduled ? requested : null, note, notify };
  const q = useQuery({
    queryKey: ["quote", lines, requested, scheduled],
    enabled: !!lines.length,
    queryFn: () => api<Quote>("/orders/quote", "POST", draft),
    retry: false,
    staleTime: 0,
  });
  const quote = q.data;
  useEffect(() => {
    if (scheduled && quote && !requested && quote.slots.length)
      setTime(quote.slots[0]);
  }, [quote, scheduled, requested]);
  function change(i: number, qty: number) {
    cart.set(
      cart.items.flatMap((x, n) =>
        n !== i ? [x] : qty > 0 ? [{ ...x, qty }] : [],
      ),
    );
  }
  async function submit() {
    if (!quote) return;
    const fingerprint = JSON.stringify(draft);
    let pending = cached.current;
    if (!pending || pending.fingerprint !== fingerprint) {
      const fresh = await q.refetch();
      if (!fresh.data || fresh.error)
        throw fresh.error || Error("Обновите расчёт");
      const f = fresh.data;
      if (
        f.changed ||
        f.eta !== quote.eta ||
        f.total !== quote.total ||
        !f.eta
      ) {
        setReview("Расчёт обновился. Проверьте стоимость и время.");
        return;
      }
      pending = {
        fingerprint,
        key: crypto.randomUUID(),
        payload: { ...draft, quote: f.quote, expires: f.expires },
      };
      cached.current = pending;
      sessionStorage.setItem("bb-submit", JSON.stringify(pending));
    }
    try {
      const o = await api<Order>("/orders", "POST", pending.payload, {
        "Idempotency-Key": pending.key,
      });
      cart.set([]);
      ["bb-note", "bb-submit", "bb-planned", "bb-notify"].forEach((k) =>
        sessionStorage.removeItem(k),
      );
      await refresh();
      nav("/orders/" + o.id, { replace: true });
    } catch (e) {
      if (
        e instanceof Error &&
        /обнов|подтверд|слот|проверь|измен/i.test(e.message)
      ) {
        cached.current = null;
        sessionStorage.removeItem("bb-submit");
        await q.refetch();
      }
      throw e;
    }
  }
  useEffect(() => {
    try {
      cached.current = JSON.parse(
        sessionStorage.getItem("bb-submit") || "null",
      );
    } catch {
      cached.current = null;
    }
  }, []);
  if (!lines.length)
    return (
      <>
        <Head title={checkout ? "Самовывоз" : "Корзина"} />
        <Empty>
          <MapPin />
          <h2>{checkout ? "BB SHOP · Рамус Молл" : "Корзина пока пуста"}</h2>
          <p>
            {checkout
              ? "Оплата при получении."
              : "Выберите напиток или соберите свой в Mix Lab."}
          </p>
          <Link className="cta" to="/menu">
            Открыть меню
          </Link>
        </Empty>
      </>
    );
  const sums = Object.fromEntries(
    macroKeys.map((k) => [
      k,
      quote?.items.reduce((s, x) => s + x[k] * x.qty, 0) ?? 0,
    ]),
  ) as Macro;
  return (
    <div className={checkout ? "checkout-page" : undefined}>
      <Head
        title={checkout ? "Оформление" : "Корзина"}
        eyebrow="BB SHOP / САМОВЫВОЗ"
      />
      {(!checkout || q.error) &&
        cart.items.map((x, i) => (
          <div className="cartrow" key={i}>
            <img src={picture(x.id)} alt="" />
            <div>
              <h3>{x.name}</h3>
              <small>
                {rub(x.price)} · {x.qty} шт.
              </small>
              {x.mix && (
                <Link className="smalllink" to={"/mix?edit=" + i}>
                  Изменить рецепт
                </Link>
              )}
              <div className="step">
                <button
                  aria-label="Уменьшить"
                  onClick={() => change(i, x.qty - 1)}
                >
                  <Minus size={16} />
                </button>
                {x.qty}
                <button
                  aria-label="Увеличить"
                  disabled={x.qty >= 10}
                  onClick={() => change(i, x.qty + 1)}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>
            <button
              className="icon"
              aria-label="Удалить"
              onClick={() => change(i, 0)}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      {q.error && (
        <p className="error">
          {q.error.message}{" "}
          <button onClick={() => q.refetch()}>Проверить ещё раз</button>
        </p>
      )}
      {quote && (
        <>
          {!checkout && (
            <div className="panel">
              <h3>На весь заказ</h3>
              <Macros food={sums} />
            </div>
          )}
          {quote.changed && (
            <div className="panel">
              <p>Цены изменились · {rub(quote.total)}</p>
              <button
                className="soft"
                onClick={() =>
                  cart.set(
                    cart.items.map((x, i) => ({
                      ...x,
                      price: quote.items[i].price,
                    })),
                  )
                }
              >
                Принять новые цены
              </button>
            </div>
          )}
        </>
      )}
      {checkout && (
        <>
          <section className="checkout-time" aria-labelledby="pickup-heading">
          <h2 id="pickup-heading">Когда забрать?</h2>
          <Chips
            values={["Как можно скорее", "Ко времени"]}
            value={scheduled ? "Ко времени" : "Как можно скорее"}
            onChange={(s) => plan(s === "Ко времени")}
          />
          {scheduled && (
            <div className="chips checkout-shortcuts">
              {[15, 30, 45].map((minutes) => {
                const target = Date.now() + minutes * 60000,
                  slot = quote?.slots.find(
                    (t) => t >= target && t < target + 600000,
                  );
                return slot ? (
                  <button key={minutes} onClick={() => setTime(slot)}>
                    Через ≈{minutes} мин
                  </button>
                ) : null;
              })}
            </div>
          )}
          {scheduled ? (
            <label>
              Свободное время · Москва
              <select
                value={requested ?? ""}
                onChange={(e) => setTime(+e.target.value)}
              >
                {!requested && <option value="" disabled>{q.isFetching ? "Проверяем доступное время…" : "Выберите время"}</option>}
                {quote?.slots.map((t) => (
                  <option key={t} value={t}>
                    {dateKey(t) === dateKey() ? "Сегодня" : "Завтра"} ·{" "}
                    {time(t)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            quote && !quote.asap && (
              <p className="checkout-hint">
                Сейчас заказать сразу не получится. Выберите «Ко времени».
              </p>
            )
          )}
          {!!quote?.eta && (
            <p className="checkout-hint">
              <Clock3 size={15} /> Ориентировочно {time(quote.early)}–
              {time(quote.eta)}. Бармен может уточнить время.
            </p>
          )}
          {scheduled && quote && quote.slots.length === 0 && <p className="checkout-hint">Свободных слотов пока нет. Попробуйте позже.</p>}
          </section>
          <label className="check">
            <input
              type="checkbox"
              checked={notify}
              onChange={(e) => {
                setNotify(e.target.checked);
                sessionStorage.setItem(
                  "bb-notify",
                  e.target.checked ? "1" : "0",
                );
              }}
            />
            Сообщить в Telegram о заказе
          </label>
        </>
      )}
      <div className="row section">
        <h2>Итого</h2>
        <b>
          {rub(
            quote?.total ?? cart.items.reduce((s, i) => s + i.price * i.qty, 0),
          )}
        </b>
      </div>
      {checkout && <p className="checkout-payment">{trial ? "Пробный заказ · без оплаты и выдачи" : "Оплата при получении"}</p>}
      <label className={checkout ? "checkout-note" : undefined}>
        Комментарий бармену <span className="muted">· необязательно</span>
        <textarea
          rows={2}
          maxLength={300}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            sessionStorage.setItem("bb-note", e.target.value);
          }}
          placeholder="Пожелания к заказу"
        />
      </label>
      {review && <p role="status">{review}</p>}
      {checkout ? (
        <Action
          disabled={!quote?.eta || quote.changed || q.isFetching}
          run={submit}
        >
          Подтвердить заказ
        </Action>
      ) : (
        <button
          className="cta"
          disabled={!quote || quote.changed}
          onClick={() => {
            const wa = tg();
            if (wa?.requestWriteAccess && wa.isVersionAtLeast?.("6.9"))
              wa.requestWriteAccess((ok) => {
                setNotify(ok);
                sessionStorage.setItem("bb-notify", ok ? "1" : "0");
                nav("/checkout");
              });
            else nav("/checkout");
          }}
        >
          К оформлению <ArrowUpRight />
        </button>
      )}
    </div>
  );
}
export function OrderList({ demo }: { demo: boolean }) {
  const orders = useOrders().data ?? [],
    inbox =
      useData<{ id: string; num: number; at: number; message: string }[]>(
        "/demo/inbox",
        8000,
        demo,
      ).data ?? [];
  return (
    <>
      <Head title="Заказы" eyebrow="САМОВЫВОЗ" />
      {!orders.length && (
        <Empty>
          <Clock3 />
          <h2>Здесь появится заказ</h2>
          <Link className="cta" to="/menu">
            Выбрать в меню
          </Link>
        </Empty>
      )}
      {orders.map((o) => (
        <Link className="ordercard" key={o.id} to={"/orders/" + o.id}>
          <small>
            {dateKey(o.created)} · {time(o.created)}
          </small>
          <div className="row">
            <h2>{numberLabel(o.num)}</h2>
            <ArrowUpRight />
          </div>
          <p>
            {statuses[o.status]} · {rub(o.total)}
          </p>
        </Link>
      ))}
      {inbox.length > 0 && (
        <>
          <Section title="Уведомления о заказах" />
          {inbox.map((m, i) => (
            <p key={i} className="panel">
              {numberLabel(m.num)} · {m.message} · {time(m.at)}
            </p>
          ))}
        </>
      )}
    </>
  );
}
export function Tracking({ demo = false }: { demo?: boolean }) {
  const id = useParams().id,
    o = useData<Details>("/orders/" + id, 6000).data,
    cart = useCart(),
    nav = useNavigate(),
    show = useNotice((s) => s.show),
    [cancel, set] = useState(false),
    [details, setDetails] = useState(false),
    [portions, qty] = useState<Record<number, number>>({});
  if (!o) return null;
  const active = ["pending", "accepted", "preparing"].includes(o.status);
  const sequence = ["pending", "accepted", "preparing", "ready", "completed"];
  const step = sequence.indexOf(o.status);
  const day = dateKey(o.eta) === dateKey() ? "Сегодня" : dateKey(o.eta).split("-").reverse().join(".");
  return (
    <article className="tracking">
      <header className="tracking-heading">
        <div><small>Номер для выдачи</small><h1>{numberLabel(o.num)}</h1></div>
        <span className="tracking-status" role="status">{statuses[o.status]}</span>
      </header>
      <ol className="order-progress" aria-label="Ход заказа">
        {sequence.map((status, index) => (
          <li key={status} className={index <= step ? "reached" : ""} aria-current={index === step ? "step" : undefined}>
            <span className="order-progress-bar" aria-hidden="true" />
            <span>{["Отправлен", "Принят", "Готовим", "Готов", "Выдан"][index]}</span>
          </li>
        ))}
      </ol>
      <div className={"tracking-pickup" + (o.status === "ready" ? " is-ready" : "")}>
        <Clock3 size={20} aria-hidden="true" />
        <div>
          <strong>{o.status === "ready" ? "Покажите номер у стойки" : active ? Date.now() > o.eta ? "Уточняем время готовности" : `${day} · ${time(o.early)}–${time(o.eta)}` : statuses[o.status]}</strong>
          <small>{active ? o.requested ? `Самовывоз к ${time(o.requested)} · время МСК` : "Ориентировочная готовность · МСК" : "BB SHOP · Рамус Молл"}</small>
        </div>
      </div>
      {o.reason && <p className="tracking-reason">{o.reason}</p>}
      <section className="tracking-items" aria-label="Состав заказа">
        <div className="tracking-section-head"><h2>Ваш заказ</h2><button onClick={() => setDetails(true)}>Подробнее <ArrowUpRight size={14} /></button></div>
        {o.items.slice(0, 3).map((item, index) => (
          <div className="tracking-item" key={index}>
            <img src={picture(item.id)} width={44} height={44} alt="" />
            <div><b>{item.name} × {item.qty}</b><small>{item.size} {item.unit}</small></div>
            <strong>{rub(item.price * item.qty)}</strong>
          </div>
        ))}
        {o.items.length > 3 && <button className="tracking-more" onClick={() => setDetails(true)}>Ещё позиций: {o.items.length - 3} · показать все</button>}
        <div className="tracking-total"><span>Итого</span><strong>{rub(o.total)}</strong></div>
      </section>
      <div className="tracking-location"><MapPin size={16} aria-hidden="true" /><span>BB SHOP · Рамус Молл<small>{demo ? "Пробный заказ · без оплаты и выдачи" : "Оплата при получении"}</small></span></div>
      <div className="tracking-actions">
        <button className="soft" onClick={() => setDetails(true)}>{o.status === "completed" ? "Состав и дневник" : "Детали и история"}</button>
        {o.status === "pending" && <button className="tracking-cancel" onClick={() => set(true)}>Отменить заказ</button>}
      </div>
      <Sheet title="Детали заказа" open={details} close={() => setDetails(false)}>
        <p>{numberLabel(o.num)} · {rub(o.total)}</p>
        {o.note && <p>Комментарий: {o.note}</p>}
        <h3>Ход заказа</h3>
        <div className="timeline">
        {o.events.map((e, i) => (
          <div key={i}>
            <Check size={16} />
            <span>
              <b>{statuses[e.status]}</b>
              {e.reason && <small>{e.reason}</small>}
            </span>
            <small>{time(e.at)}</small>
          </div>
        ))}
      </div>
      <Section title="Состав заказа" />
      {o.items.map((x, i) => (
        <div className="panel" key={i}>
          <div className="row">
            <b>
              {x.name} × {x.qty}
            </b>
            {rub(x.price * x.qty)}
          </div>
          <p>{ingredientText(x.composition)}</p>
          {o.status === "completed" && (
            <>
              <label>
                Съедено порций
                <input
                  type="number"
                  step=".25"
                  min=".25"
                  max={x.qty}
                  value={portions[i] ?? 1}
                  onChange={(e) => qty({ ...portions, [i]: +e.target.value })}
                />
              </label>
              <Action
                className="soft"
                run={async () => {
                  await api("/nutrition/entries", "POST", {
                    id: o.id + "-" + i,
                    name: x.name,
                    kcal: 0,
                    protein: 0,
                    fat: 0,
                    carbs: 0,
                    orderId: o.id,
                    index: i,
                    qty: portions[i] ?? 1,
                  });
                  await refresh();
                  show("Порция учтена в дневнике");
                }}
              >
                Добавить в дневник
              </Action>
            </>
          )}
        </div>
      ))}
      <p>{rub(o.total)} · {demo ? "пробный заказ" : "оплата при получении"}</p>
      <Action
        run={async () => {
          const lines = o.items.map((x) => ({
            id: x.id,
            mix: x.mix,
            name: x.name,
            qty: x.qty,
            price: x.price,
          }));
          await api("/orders/quote", "POST", {
            lines,
            requested: null,
            note: "",
            notify: false,
          });
          if (cart.items.length) throw Error("Для повтора освободите корзину");
          cart.set(lines);
          nav("/cart");
        }}
      >
        Повторить заказ
      </Action>
      </Sheet>
      <Sheet title="Отменить заказ?" open={cancel} close={() => set(false)}>
        <Action
          run={async () => {
            await api("/orders/" + o.id + "/cancel", "POST", {
              nextStatus: "cancelled",
              expectedVersion: o.version,
            });
            await refresh();
            set(false);
          }}
        >
          Подтвердить отмену
        </Action>
      </Sheet>
    </article>
  );
}
