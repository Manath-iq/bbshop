import { useState } from "react";
import { ingredientText, api, refresh, useData, useOrders } from "./data";
import { Action, Chips, Empty, Head, Section, Sheet } from "./ui";
import {
  dateKey,
  numberLabel,
  rub,
  statuses,
  time,
  transitions,
  type Food,
  type Ingredient,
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
  return <Queue />;
}
const tabs = [
  "Новые",
  "Запланированные",
  "Готовим",
  "Готовы",
  "История",
  "Меню",
];
function Queue() {
  const orders = useOrders(true).data ?? [],
    [tab, setTab] = useState(tabs[0]),
    [id, setId] = useState(""),
    today = orders.filter((o) => dateKey(o.eta) === dateKey());
  const list = orders
    .filter((o) =>
      tab === tabs[0]
        ? o.status === "pending"
        : tab === tabs[1]
          ? o.status === "accepted" || (o.requested && o.status === "pending")
          : tab === tabs[2]
            ? o.status === "preparing"
            : tab === tabs[3]
              ? o.status === "ready"
              : !transitions[o.status],
    )
    .sort((a, b) => a.start - b.start);
  return (
    <>
      <Head title="Панель бара" eyebrow="РАБОЧЕЕ МЕСТО" />
      <div className="staffstats">
        {["pending", "preparing", "ready", "completed"].map((k) => (
          <div key={k}>
            <b>{today.filter((o) => o.status === k).length}</b>
            <small>{statuses[k]}</small>
          </div>
        ))}
      </div>
      <p className="muted">
        Выдано на{" "}
        {rub(
          today
            .filter((o) => o.status === "completed")
            .reduce((s, o) => s + o.total, 0),
        )}{" "}
        · Просрочено{" "}
        {
          today.filter(
            (o) =>
              ["accepted", "pending", "preparing"].includes(o.status) &&
              o.eta < Date.now(),
          ).length
        }
      </p>
      <Chips values={tabs} value={tab} onChange={setTab} />
      {tab === "Меню" ? (
        <ManageMenu />
      ) : (
        <>
          {!list.length && <Empty>В этой очереди пока нет заказов.</Empty>}
          {list.map((o) => (
            <button
              className="ordercard"
              key={o.id}
              onClick={() => setId(o.id)}
            >
              <small>
                {statuses[o.status]} · {dateKey(o.start)}
              </small>
              <div className="row">
                <h2>{numberLabel(o.num)}</h2>
                <b>{time(o.eta)}</b>
              </div>
              <p>{o.items.map((x) => x.name + " × " + x.qty).join(", ")}</p>
              {o.eta < Date.now() &&
                transitions[o.status] &&
                o.status !== "ready" && <small>Ориентир прошёл</small>}
            </button>
          ))}
        </>
      )}
      {id && <StaffOrder id={id} close={() => setId("")} />}
    </>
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
function StaffOrder({ id, close }: { id: string; close: () => void }) {
  const o = useData<Details>("/staff/orders/" + id, 6000).data,
    [target, set] = useState(""),
    [reason, setReason] = useState(""),
    [eta, setEta] = useState("");
  if (!o) return null;
  return (
    <Sheet open close={close} title={numberLabel(o.num)}>
      <p>
        {statuses[o.status]} · Создан {time(o.created)} · Старт {time(o.start)}{" "}
        · К {time(o.eta)}
      </p>
      {o.items.map((f, i) => (
        <div className="panel" key={i}>
          <b>
            {f.name} × {f.qty} · {f.size} {f.unit}
          </b>
          <p>{ingredientText(f.composition)}</p>
          <small>Аллергены · {f.allergens || "не указаны"}</small>
        </div>
      ))}
      <p>{rub(o.total)} · при получении</p>
      {o.note && <p>Комментарий · {o.note}</p>}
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
            Карточка Telegram · {{ demo: "симуляция", queued: "в очереди", sent: "обновлена", failed: "не доставлена" }[o.widget.state]}
          </small>
          {o.widget.state === "failed" && (
            <Action className="soft" run={async () => {
              await api("/staff/orders/" + o.id + "/widget/retry", "POST", {});
              await refresh();
            }}>Повторить отправку карточки</Action>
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
      {!target ? (
        <div className="actions">
          {(transitions[o.status] ?? []).map((s, i) => (
            <button
              key={s}
              className={i ? "soft" : "cta"}
              onClick={() => set(s)}
            >
              {verbs[s]}
            </button>
          ))}
          {["pending", "accepted", "preparing"].includes(o.status) && (
            <button className="soft" onClick={() => set("eta")}>
              Изменить ETA
            </button>
          )}
        </div>
      ) : (
        <>
          <h3>{verbs[target] ?? "Время готовности"}</h3>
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
          <label>
            Пояснение
            <input
              value={reason}
              maxLength={300}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Action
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
                  expectedVersion: o.version,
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
          <button className="soft" onClick={() => set("")}>
            Назад
          </button>
        </>
      )}
    </Sheet>
  );
}
function ManageMenu() {
  const menu = useData<{ products: Food[]; ingredients: Ingredient[] }>(
      "/staff/catalog",
    ).data,
    [kind, setKind] = useState<"products" | "ingredients">("products"),
    [item, set] = useState<Food | Ingredient | null>(null);
  return (
    <>
      <Section title="Управление меню" />
      <Chips
        values={["Товары", "Ингредиенты"]}
        value={kind === "products" ? "Товары" : "Ингредиенты"}
        onChange={(s) => setKind(s === "Товары" ? "products" : "ingredients")}
      />
      {menu?.[kind].map((x) => (
        <button
          className="panel linkrow"
          key={x.id}
          onClick={() => set({ ...x })}
        >
          <b>{x.name}</b>
          <small>{x.available ? rub(x.price) : "Нет в наличии"}</small>
        </button>
      ))}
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
    </>
  );
}
