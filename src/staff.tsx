import { useState } from "react";
import {
  ArrowUpRight,
  Clock3,
  MessageSquare,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { ingredientText, api, refresh, useData, useOrders } from "./data";
import { Action, Chips, Empty, Head, Sheet } from "./ui";
import {
  dateKey,
  numberLabel,
  rub,
  statuses,
  time,
  transitions,
  type Food,
  type Ingredient,
  type Order,
} from "../shared/domain";
import type { Details } from "./orders";
export function Staff({ demo, staff }: { demo: boolean; staff: boolean }) {
  const [enabled, set] = useState(staff);
  if (!enabled)
    return (
      <>
        <Head title="Панель бара" />
        <Empty>
          {demo ? (
            <>
              <p>Здесь появятся заказы, оформленные в вашей сессии.</p>
              <Action
                run={async () => {
                  await api("/demo/staff", "POST", {});
                  set(true);
                }}
              >
                Открыть панель сотрудника
              </Action>
            </>
          ) : (
            "Доступ предоставляется сотрудникам бара."
          )}
        </Empty>
      </>
    );
  return <Queue demo={demo} />;
}
const filters = ["Все", "Новые", "В работе", "Готовы"] as const;
const nextStatus: Record<string, string> = {
  pending: "accepted",
  accepted: "preparing",
  preparing: "ready",
  ready: "completed",
};
const staffLabels: Record<string, string> = {
  ...statuses,
  pending: "Новый",
  ready: "К выдаче",
};
type Decision = { target: string; version: number };
function matchesFilter(order: Order, filter: string) {
  if (filter === "Новые") return order.status === "pending";
  if (filter === "В работе")
    return ["accepted", "preparing"].includes(order.status);
  if (filter === "Готовы") return order.status === "ready";
  return !!transitions[order.status];
}
function Queue({ demo }: { demo: boolean }) {
  const query = useOrders(true);
  const orders = query.data ?? [];
  const [section, setSection] = useState("Заказы");
  const [filter, setFilter] = useState<string>("Все");
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("all");
  const [opened, setOpened] = useState<{
    id: string;
    decision?: Decision;
  } | null>(null);
  const today = orders.filter((order) => dateKey(order.eta) === dateKey());
  const active = orders.filter((order) => !!transitions[order.status]);
  const list = orders
    .filter((order) => {
      const inSection =
        section === "История"
          ? !transitions[order.status]
          : matchesFilter(order, filter);
      const inDay = day === "all" || dateKey(order.eta) === day;
      const text =
        `${numberLabel(order.num)} ${order.items.map((item) => item.name).join(" ")}`.toLocaleLowerCase(
          "ru",
        );
      return (
        inSection &&
        inDay &&
        text.includes(search.trim().toLocaleLowerCase("ru"))
      );
    })
    .sort((a, b) =>
      section === "История" ? b.created - a.created : a.eta - b.eta,
    );
  return (
    <div className="staff-workspace">
      <header className="staff-header">
        <div>
          <h1>Панель бара</h1>
          <p>
            {demo
              ? "Пробная смена · заказы вашей сессии"
              : "Заказы, приготовление и выдача"}
          </p>
        </div>
        <button
          className="icon"
          aria-label="Обновить очередь"
          disabled={query.isFetching}
          onClick={() => refresh()}
        >
          <RefreshCw size={18} />
        </button>
      </header>
      <nav className="staff-sections" aria-label="Разделы панели бара">
        {["Заказы", "Меню", "История"].map((label) => (
          <button
            key={label}
            aria-pressed={section === label}
            onClick={() => {
              setSection(label);
              setSearch("");
              setDay("all");
            }}
          >
            {label}
            {label === "Заказы" && <span>{active.length}</span>}
          </button>
        ))}
      </nav>
      {section === "Меню" ? (
        <ManageMenu />
      ) : (
        <>
          {section === "Заказы" ? (
            <div className="staff-filters" aria-label="Статусы заказов">
              {filters.map((label) => (
                <button
                  key={label}
                  aria-pressed={filter === label}
                  onClick={() => setFilter(label)}
                >
                  {label}
                  <b>
                    {
                      active.filter((order) => matchesFilter(order, label))
                        .length
                    }
                  </b>
                </button>
              ))}
            </div>
          ) : (
            <p className="staff-history-summary">
              Сегодня выдано:{" "}
              {today.filter((order) => order.status === "completed").length} ·{" "}
              {rub(
                today
                  .filter((order) => order.status === "completed")
                  .reduce((sum, order) => sum + order.total, 0),
              )}
            </p>
          )}
          <div className="staff-tools">
            <label className="staff-search">
              <Search size={16} aria-hidden="true" />
              <input
                aria-label="Найти заказ"
                placeholder="Номер или напиток"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <select
              aria-label="Дата самовывоза"
              value={day}
              onChange={(e) => setDay(e.target.value)}
            >
              <option value="all">Все даты</option>
              <option value={dateKey()}>Сегодня</option>
              <option value={dateKey(Date.now() + 86400000)}>Завтра</option>
            </select>
          </div>
          {query.isPending && (
            <div className="skeleton" aria-label="Загружаем заказы" />
          )}
          {!query.isPending && !list.length && (
            <div className="staff-empty">
              <Clock3 size={28} />
              <h2>{search ? "Ничего не найдено" : "Всё спокойно"}</h2>
              <p>
                {search
                  ? "Попробуйте другой номер или название."
                  : "Заказы появятся здесь автоматически."}
              </p>
            </div>
          )}
          <div className="staff-queue">
            {list.map((order) => (
              <article
                key={order.id}
                className={
                  "staff-order" +
                  (["pending", "accepted", "preparing"].includes(
                    order.status,
                  ) && order.eta < Date.now()
                    ? " is-late"
                    : "")
                }
              >
                <button
                  className="staff-order-heading"
                  onClick={() => setOpened({ id: order.id })}
                  aria-label={`Открыть ${numberLabel(order.num)}`}
                >
                  <div>
                    <span className={"staff-status status-" + order.status}>
                      {staffLabels[order.status]}
                    </span>
                    <h2>{numberLabel(order.num)}</h2>
                  </div>
                  <div className="staff-order-time">
                    <strong>{time(order.eta)}</strong>
                    <small>
                      {dateKey(order.eta) === dateKey()
                        ? "Сегодня"
                        : dateKey(order.eta).split("-").reverse().join(".")}
                    </small>
                  </div>
                </button>
                <ul className="staff-order-items">
                  {order.items.slice(0, 3).map((item, index) => (
                    <li key={index}>
                      <b>{item.qty}×</b>
                      <span>{item.name}</span>
                    </li>
                  ))}
                </ul>
                {order.items.length > 3 && (
                  <button
                    className="staff-more"
                    onClick={() => setOpened({ id: order.id })}
                  >
                    Ещё позиций: {order.items.length - 3}
                  </button>
                )}
                {order.note && (
                  <p className="staff-note-preview">
                    <MessageSquare size={14} />
                    <span>{order.note}</span>
                  </p>
                )}
                {["pending", "accepted", "preparing"].includes(order.status) &&
                  order.eta < Date.now() && (
                    <p className="staff-late-label">Время готовности прошло</p>
                  )}
                {order.requested && order.start > Date.now() && (
                  <p className="staff-planned">
                    Начать примерно в {time(order.start)}
                  </p>
                )}
                <div className="staff-order-actions">
                  <button
                    className="staff-detail-button"
                    onClick={() => setOpened({ id: order.id })}
                  >
                    Состав <ArrowUpRight size={15} />
                  </button>
                  {nextStatus[order.status] ? (
                    <button
                      className="staff-next"
                      onClick={() =>
                        setOpened({
                          id: order.id,
                          decision: {
                            target: nextStatus[order.status],
                            version: order.version,
                          },
                        })
                      }
                    >
                      {verbs[nextStatus[order.status]]}
                    </button>
                  ) : (
                    <strong>{rub(order.total)}</strong>
                  )}
                </div>
              </article>
            ))}
          </div>
          <p className="staff-updated">
            Обновлено в {time(query.dataUpdatedAt || Date.now())} · последние{" "}
            {orders.length} заказов
          </p>
        </>
      )}
      {opened && (
        <StaffOrder
          key={opened.id}
          id={opened.id}
          decision={opened.decision}
          demo={demo}
          close={() => setOpened(null)}
        />
      )}
    </div>
  );
}
const verbs: Record<string, string> = {
  accepted: "Принять",
  preparing: "Начать готовить",
  ready: "Готово",
  completed: "Выдать",
  cancelled: "Отменить",
  rejected: "Отклонить",
  not_collected: "Закрыть как невыданный",
};
function StaffOrder({
  id,
  decision,
  demo,
  close,
}: {
  id: string;
  decision?: Decision;
  demo: boolean;
  close: () => void;
}) {
  const o = useData<Details>("/staff/orders/" + id, 6000).data,
    [action, setAction] = useState<Decision | null>(decision ?? null),
    [reason, setReason] = useState(""),
    [eta, setEta] = useState("");
  if (!o)
    return (
      <Sheet open close={close} title="Заказ">
        <div className="skeleton" aria-label="Загружаем заказ" />
      </Sheet>
    );
  if (action) {
    const target = action.target;
    const requiresReason = [
      "eta",
      "cancelled",
      "rejected",
      "not_collected",
    ].includes(target);
    const stale = action.version !== o.version;
    return (
      <Sheet
        open
        close={close}
        title={`${verbs[target] ?? "Изменить время"} · ${numberLabel(o.num)}`}
      >
        <div className="staff-confirm">
          <p>
            {target === "ready"
              ? "Клиент получит сообщение о готовности."
              : target === "completed"
                ? "Подтвердите, что заказ передан клиенту."
                : target === "preparing"
                  ? "Заказ перейдёт в приготовление."
                  : target === "accepted"
                    ? "Клиент увидит, что заказ принят."
                    : "Изменение сохранится в истории заказа."}
          </p>
          <div className="staff-confirm-summary">
            {o.items.map((item, index) => (
              <p key={index}>
                <b>{item.qty}×</b> {item.name}
              </p>
            ))}
          </div>
          {o.note && <p className="staff-order-note">Комментарий: {o.note}</p>}
          {target === "eta" && (
            <label>
              Время, Москва
              <input
                type="time"
                value={eta}
                onChange={(e) => setEta(e.target.value)}
              />
            </label>
          )}
          {requiresReason && (
            <label>
              Пояснение
              <input
                value={reason}
                maxLength={300}
                placeholder="Кратко опишите причину"
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          )}
          {stale && (
            <p className="error" role="alert">
              Заказ уже изменился. Вернитесь к деталям и проверьте статус.
            </p>
          )}
          <Action
            disabled={
              stale ||
              (requiresReason && !reason.trim()) ||
              (target === "eta" && !eta)
            }
            run={async () => {
              await api(
                "/staff/orders/" +
                  id +
                  "/" +
                  (target === "eta" ? "eta" : "transition"),
                target === "eta" ? "PATCH" : "POST",
                {
                  nextStatus: target,
                  reason,
                  expectedVersion: action.version,
                  eta:
                    target === "eta"
                      ? Date.parse(dateKey(o.eta) + "T" + eta + ":00+03:00")
                      : undefined,
                },
              );
              await refresh();
              close();
            }}
          >
            Подтвердить
          </Action>
          <button className="soft" onClick={() => setAction(null)}>
            Назад к заказу
          </button>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet open close={close} title={numberLabel(o.num)}>
      <div className="staff-detail-meta">
        <span className={"staff-status status-" + o.status}>
          {staffLabels[o.status]}
        </span>
        <strong>К {time(o.eta)} · МСК</strong>
      </div>
      {nextStatus[o.status] && (
        <button
          className="cta"
          onClick={() =>
            setAction({ target: nextStatus[o.status], version: o.version })
          }
        >
          {verbs[nextStatus[o.status]]}
        </button>
      )}
      {o.note && (
        <div className="staff-order-note">
          <MessageSquare size={16} />
          <div>
            <b>Комментарий клиента</b>
            <p>{o.note}</p>
          </div>
        </div>
      )}
      <h3 className="staff-detail-title">Что приготовить</h3>
      {o.items.map((f, i) => (
        <div className="staff-recipe" key={i}>
          <b>
            {f.name} × {f.qty} · {f.size} {f.unit}
          </b>
          <p>{ingredientText(f.composition)}</p>
          <small>Аллергены · {f.allergens || "не указаны"}</small>
        </div>
      ))}
      <p className="staff-detail-payment">
        {rub(o.total)} · {demo ? "пробный заказ" : "оплата при получении"}
      </p>
      {!!transitions[o.status]?.length && (
        <details className="staff-disclosure">
          <summary>
            <SlidersHorizontal size={16} /> Время и другие действия
          </summary>
          <div className="staff-secondary-actions">
            {["pending", "accepted", "preparing"].includes(o.status) && (
              <button
                className="soft"
                onClick={() => {
                  setEta(time(o.eta));
                  setAction({ target: "eta", version: o.version });
                }}
              >
                Изменить время
              </button>
            )}
            {(transitions[o.status] ?? [])
              .filter((status) => status !== nextStatus[o.status])
              .map((status) => (
                <button
                  key={status}
                  className="soft"
                  onClick={() =>
                    setAction({ target: status, version: o.version })
                  }
                >
                  {verbs[status]}
                </button>
              ))}
          </div>
        </details>
      )}
      <details className="staff-disclosure">
        <summary>
          История и уведомления
          {o.notifications.some((n) => n.state === "failed") ||
          o.widget?.state === "failed"
            ? " · есть ошибка доставки"
            : ""}
        </summary>
        <p className="muted">
          Создан {time(o.created)} · плановый старт {time(o.start)}
        </p>
        <div className="timeline">
          {o.events.map((e, i) => (
            <div key={i}>
              {time(e.at)} · {statuses[e.status]} {e.reason}
            </div>
          ))}
        </div>
        {o.widget && (
          <div>
            <small>
              Карточка Telegram ·{" "}
              {
                {
                  demo: "симуляция",
                  queued: "в очереди",
                  sent: "обновлена",
                  failed: "не доставлена",
                }[o.widget.state]
              }
            </small>
            {o.widget.state === "failed" && (
              <Action
                className="soft"
                run={async () => {
                  await api(
                    "/staff/orders/" + o.id + "/widget/retry",
                    "POST",
                    {},
                  );
                  await refresh();
                }}
              >
                Повторить отправку карточки
              </Action>
            )}
          </div>
        )}
        {o.notifications.map((n) => (
          <div key={n.id}>
            <small>
              Уведомление ·{" "}
              {
                {
                  demo: "в приложении",
                  queued: "в очереди",
                  sent: "отправлено",
                  failed: "не доставлено",
                }[n.state]
              }
            </small>
            {n.state === "failed" && (
              <Action
                className="soft"
                run={async () => {
                  await api(
                    "/staff/notifications/" + n.id + "/retry",
                    "POST",
                    {},
                  );
                  await refresh();
                }}
              >
                Повторить отправку
              </Action>
            )}
          </div>
        ))}
      </details>
    </Sheet>
  );
}
function ManageMenu() {
  const menu = useData<{ products: Food[]; ingredients: Ingredient[] }>(
      "/staff/catalog",
    ).data,
    [kind, setKind] = useState<"products" | "ingredients">("products"),
    [search, setSearch] = useState(""),
    [onlyUnavailable, setOnlyUnavailable] = useState(false),
    [item, set] = useState<Food | Ingredient | null>(null);
  const items = (menu?.[kind] ?? []).filter(
    (entry) =>
      (!onlyUnavailable || !entry.available) &&
      entry.name
        .toLocaleLowerCase("ru")
        .includes(search.toLocaleLowerCase("ru").trim()),
  );
  return (
    <div className="staff-menu">
      <p className="staff-menu-help">
        Закончилась позиция? Уберите её из продажи одним нажатием.
      </p>
      <Chips
        values={["Товары", "Ингредиенты"]}
        value={kind === "products" ? "Товары" : "Ингредиенты"}
        onChange={(s) => setKind(s === "Товары" ? "products" : "ingredients")}
      />
      <label className="staff-search">
        <Search size={16} aria-hidden="true" />
        <input
          aria-label="Найти позицию"
          placeholder="Поиск по названию"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <label className="check staff-stop-filter">
        <input
          type="checkbox"
          checked={onlyUnavailable}
          onChange={(e) => setOnlyUnavailable(e.target.checked)}
        />
        Только стоп-лист
      </label>
      <div className="staff-menu-list">
        {items.map((entry) => (
          <div
            className="staff-menu-row"
            role="group"
            aria-label={entry.name}
            key={entry.id}
          >
            <button
              className="staff-menu-edit"
              onClick={() => set({ ...entry })}
            >
              <b>{entry.name}</b>
              <small>
                {rub(entry.price)} ·{" "}
                {entry.available ? "В наличии" : "Стоп-лист"}
              </small>
            </button>
            <div className="staff-menu-toggle">
              <Action
                className={
                  entry.available
                    ? "staff-availability"
                    : "staff-availability is-off"
                }
                run={async () => {
                  await api("/staff/" + kind + "/" + entry.id, "PATCH", {
                    ...entry,
                    available: !entry.available,
                  });
                  await refresh();
                }}
              >
                {entry.available ? "Убрать" : "Вернуть"}
              </Action>
            </div>
          </div>
        ))}
      </div>
      {menu && !items.length && (
        <div className="staff-empty">
          <h2>{onlyUnavailable ? "Стоп-лист пуст" : "Позиции не найдены"}</h2>
          <p>Попробуйте изменить поиск или фильтр.</p>
        </div>
      )}
      <Sheet
        open={!!item}
        close={() => set(null)}
        title={item?.name ?? "Позиция"}
      >
        {item && (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={item.available}
                onChange={(e) => set({ ...item, available: e.target.checked })}
              />
              В наличии
            </label>
            <label>
              Цена, ₽
              <input
                type="number"
                step=".01"
                value={item.price / 100}
                onChange={(e) =>
                  set({ ...item, price: Math.round(+e.target.value * 100) })
                }
              />
            </label>
            {"prepMin" in item && (
              <div className="two">
                {(["prepMin", "prepMax"] as const).map((k, i) => (
                  <label key={k}>
                    {i ? "До, мин" : "От, мин"}
                    <input
                      type="number"
                      value={item[k]}
                      onChange={(e) => set({ ...item, [k]: +e.target.value })}
                    />
                  </label>
                ))}
              </div>
            )}
            <Action
              run={async () => {
                await api("/staff/" + kind + "/" + item.id, "PATCH", item);
                await refresh();
                set(null);
              }}
            >
              Сохранить
            </Action>
          </>
        )}
      </Sheet>
    </div>
  );
}
