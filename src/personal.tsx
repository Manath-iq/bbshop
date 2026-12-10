import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  Droplet,
  Plus,
  UserRound,
} from "lucide-react";
import { motion } from "motion/react";
import {
  dateKey,
  goals,
  maintenance,
  rankFood,
  stages,
  types,
  type Macro,
  type Profile,
} from "../shared/domain";
import {
  useCurrentWorkout,
  useWorkout,
  useProfile,
  useData,
  api,
  refresh,
  useFoods,
  useNotice,
  defaultWorkout,
} from "./data";
import {
  Head,
  Section,
  Chips,
  Card,
  Action,
  Sheet,
  macroKeys,
  macroNames,
  Empty,
} from "./ui";
export function WorkoutPage() {
  const w = useCurrentWorkout(),
    save = useWorkout((s) => s.save),
    foods = useFoods().data ?? [],
    p = useProfile().data,
    rank = rankFood(foods, w, p ?? undefined);
  return (
    <>
      <Head title="Workout Mode" eyebrow="ПОДБОР ПО ТРЕНИРОВКЕ" />
      <div className="workpanel">
        <Activity />
        <h2>Когда тренировка?</h2>
        <Chips
          values={stages}
          value={w.stage}
          onChange={(stage) => save({ ...w, stage })}
        />
      </div>
      {w.stage !== stages[0] && (
        <div className="panel">
          <h3>Тип нагрузки</h3>
          <Chips
            values={types}
            value={w.type}
            onChange={(type) => save({ ...w, type })}
          />
          <h3>Длительность</h3>
          <Chips
            values={["До 30 мин", "30–60 мин", "Более 60 мин"]}
            value={w.duration}
            onChange={(duration) => save({ ...w, duration })}
          />
          <h3>Интенсивность</h3>
          <Chips
            values={["Низкая", "Обычная", "Высокая"]}
            value={w.intensity}
            onChange={(intensity) => save({ ...w, intensity })}
          />
          {[stages[1], stages[3]].includes(w.stage) && (
            <label>
              {w.stage === stages[1]
                ? "До начала, мин"
                : "После окончания, мин"}
              <input
                type="number"
                min={0}
                value={w.minutes}
                onChange={(e) => save({ ...w, minutes: e.target.value })}
              />
            </label>
          )}
          <button className="soft" onClick={() => save(defaultWorkout)}>
            Сбросить режим
          </button>
        </div>
      )}
      <Section title="В твоём режиме" to="/menu?workout=1" />
      <div className="grid">
        {rank.slice(0, 4).map(({ f, reason }) => (
          <Card f={f} reason={reason} key={f.id} />
        ))}
      </div>
      {!rank.length && <Empty>Нет подходящих позиций</Empty>}
    </>
  );
}
const blank: Profile = {
  adult: false,
  consent: true,
  formula: "",
  activity: "1.2",
  goal: goals[0],
  exclude: "",
  favorite: "",
};
export function ProfilePage({
  demo,
  staff,
}: {
  demo: boolean;
  staff: boolean;
}) {
  const data = useProfile(),
    profile = data.data,
    [edit, setEdit] = useState(false),
    [del, setDel] = useState(false),
    [p, set] = useState<Profile>(profile ?? blank),
    [consent, agree] = useState(!!profile),
    show = useNotice((s) => s.show);
  return (
    <>
      <Head title="Профиль" eyebrow="ЛИЧНЫЙ КАБИНЕТ" />
      <div className="profilecard">
        <UserRound />
        <h2>{profile ? profile.goal : "Мои предпочтения"}</h2>
        <p>
          {profile
            ? "Настройки подбора и ориентиры питания"
            : "Покупки доступны без анкеты."}
        </p>
        <button
          className="darkbtn"
          onClick={() => {
            set(profile ?? blank);
            agree(!!profile);
            setEdit(true);
          }}
        >
          {profile ? "Редактировать" : "Настроить профиль"}{" "}
          <ArrowUpRight size={16} />
        </button>
      </div>
      <Link className="panel linkrow" to="/nutrition">
        <BookOpen /> Дневник питания <ArrowUpRight />
      </Link>
      <Link className="panel linkrow" to="/workout">
        <Activity /> Workout Mode <ArrowUpRight />
      </Link>
      {(demo || staff) && (
        <Link className="panel linkrow" to="/staff">
          {demo ? "Демо-панель сотрудника" : "Панель сотрудника"}{" "}
          <ArrowUpRight />
        </Link>
      )}
      {profile && (
        <button className="soft" onClick={() => setDel(true)}>
          Удалить профиль и дневник
        </button>
      )}
      <Sheet title="Настройки профиля" open={edit} close={() => setEdit(false)}>
        {demo && <p>Демо-анкета. Используйте вымышленные значения.</p>}
        <label>
          Цель
          <select
            value={p.goal}
            onChange={(e) => set({ ...p, goal: e.target.value })}
          >
            {goals.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={p.adult}
            onChange={(e) => set({ ...p, adult: e.target.checked })}
          />
          Мне есть 18 лет
        </label>
        <div className="two">
          {(["age", "height", "weight"] as const).map((k, i) => (
            <label key={k}>
              {["Возраст, лет", "Рост, см", "Вес, кг"][i]}
              <input
                type="number"
                value={p[k] ?? ""}
                onChange={(e) =>
                  set({
                    ...p,
                    [k]: e.target.value ? +e.target.value : undefined,
                  })
                }
              />
            </label>
          ))}
        </div>
        <label>
          Коэффициент для расчёта энергии
          <select
            value={p.formula}
            onChange={(e) =>
              set({ ...p, formula: e.target.value as Profile["formula"] })
            }
          >
            <option value="">Не указывать</option>
            <option value="+5">Мужской</option>
            <option value="-161">Женский</option>
          </select>
        </label>
        <label>
          Общая активность
          <select
            value={p.activity}
            onChange={(e) =>
              set({ ...p, activity: e.target.value as Profile["activity"] })
            }
          >
            {["Низкая", "Умеренная", "Высокая"].map((x, i) => (
              <option value={["1.2", "1.5", "1.7"][i]} key={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
        <label>
          Любимая категория
          <select
            value={p.favorite}
            onChange={(e) => set({ ...p, favorite: e.target.value })}
          >
            {["", "Протеин", "Смузи", "Напитки", "Перекусы", "Еда"].map((x) => (
              <option key={x} value={x}>
                {x || "Любая"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Исключить ингредиенты и аллергены
          <input
            placeholder="Например, молоко, кофе"
            value={p.exclude}
            onChange={(e) => set({ ...p, exclude: e.target.value })}
          />
        </label>
        <h3>Свои дневные ориентиры</h3>
        <div className="two">
          {([...macroKeys, "water"] as const).map((k, i) => (
            <label key={k}>
              {[...macroNames, "Вода, мл"][i]}
              <input
                type="number"
                value={p.targets?.[k] ?? ""}
                onChange={(e) =>
                  set({
                    ...p,
                    targets: {
                      ...p.targets,
                      [k]: e.target.value ? +e.target.value : undefined,
                    },
                  })
                }
              />
            </label>
          ))}
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => agree(e.target.checked)}
          />
          Согласен сохранить профиль
        </label>
        <Action
          disabled={!consent}
          run={async () => {
            await api("/profile", "PUT", p);
            await refresh();
            setEdit(false);
            show("Профиль сохранён");
          }}
        >
          Сохранить
        </Action>
        <button className="soft" onClick={() => setEdit(false)}>
          Пропустить
        </button>
      </Sheet>
      <Sheet open={del} close={() => setDel(false)} title="Удалить данные?">
        <p>
          Будут удалены профиль, дневник питания и записи воды. История заказов
          сохранится.
        </p>
        <Action
          run={async () => {
            await api("/profile", "DELETE");
            await refresh();
            setDel(false);
          }}
        >
          Удалить профиль и дневник
        </Action>
      </Sheet>
    </>
  );
}
type Entry = Macro & { id: string; name: string };
const emptyEntry = (): Entry => ({
  id: crypto.randomUUID(),
  name: "",
  kcal: 0,
  protein: 0,
  fat: 0,
  carbs: 0,
});
export function Nutrition() {
  const [day, setDay] = useState(dateKey()),
    data = useData<{
      nutrition: Entry[];
      hydration: { id: string; volume: number }[];
    }>("/nutrition/day?date=" + day).data,
    p = useProfile().data,
    [entry, setEntry] = useState<Entry | null>(null),
    [editing, edit] = useState(false),
    foods = useFoods().data ?? [],
    w = useCurrentWorkout(),
    m = maintenance(p ?? undefined);
  const totals = Object.fromEntries(
      macroKeys.map((k) => [
        k,
        (data?.nutrition ?? []).reduce((a, e) => a + e[k], 0),
      ]),
    ),
    water = data?.hydration.reduce((s, e) => s + e.volume, 0) ?? 0;
  return (
    <>
      <Head title="Дневник питания" eyebrow="SMART NUTRITION" />
      <label>
        День
        <input
          type="date"
          max={dateKey()}
          value={day}
          onChange={(e) => e.target.value && setDay(e.target.value)}
        />
      </label>
      <div className="nutgrid">
        {macroKeys.map((k, i) => (
          <div className="stat" key={k}>
            <small>{macroNames[i]}</small>
            <b>
              {Math.round(totals[k])}
              <em>{i ? "г" : "ккал"}</em>
            </b>
            {!!p?.targets?.[k] && (
              <>
                <progress max={p.targets[k]} value={totals[k]} />
                <small>Ориентир {p.targets[k]}</small>
              </>
            )}
          </div>
        ))}
      </div>
      <p className="muted">Учитываются только внесённые порции.</p>
      {m && (
        <p className="panel">
          Оценка поддержания · {m} ккал в день. При особых ограничениях
          используйте план специалиста.
        </p>
      )}
      <div className="water">
        <Droplet />
        <h2>Вода</h2>
        <b>
          {water} <small>мл</small>
        </b>
        {p?.targets?.water && <progress value={water} max={p.targets.water} />}
        <div className="chips">
          {[150, 250, 500].map((v) => (
            <Action
              key={v}
              disabled={day !== dateKey()}
              className="soft"
              run={async () => {
                await api("/hydration/entries", "POST", {
                  id: crypto.randomUUID(),
                  volume: v,
                });
                await refresh();
              }}
            >
              +{v} мл
            </Action>
          ))}
        </div>
      </div>
      {data?.hydration.map((e) => (
        <div className="row record" key={e.id}>
          Вода · {e.volume} мл
          <Action
            className="soft"
            run={async () => {
              await api("/hydration/entries/" + e.id, "DELETE");
              await refresh();
            }}
          >
            Удалить
          </Action>
        </div>
      ))}
      <Section title="Мои порции" />
      {!data?.nutrition.length && <Empty>Пока нет записей за этот день.</Empty>}
      {data?.nutrition.map((e) => (
        <div className="panel" key={e.id}>
          <b>{e.name}</b>
          <p>{Math.round(e.kcal)} ккал</p>
          <button
            className="soft"
            onClick={() => {
              setEntry(e);
              edit(true);
            }}
          >
            Изменить
          </button>{" "}
          <Action
            className="soft"
            run={async () => {
              await api("/nutrition/entries/" + e.id, "DELETE");
              await refresh();
            }}
          >
            Удалить
          </Action>
        </div>
      ))}
      <motion.button
        whileTap={{ scale: 0.98 }}
        className="cta"
        disabled={day !== dateKey()}
        onClick={() => {
          setEntry(emptyEntry());
          edit(false);
        }}
      >
        <Plus /> Добавить порцию
      </motion.button>
      <Section title="Из меню" to="/menu" />
      <div className="grid">
        {rankFood(foods, w, p ?? undefined)
          .slice(0, 2)
          .map((x) => (
            <Card key={x.f.id} f={x.f} />
          ))}
      </div>
      <Sheet open={!!entry} close={() => setEntry(null)} title="Запись питания">
        {entry && (
          <>
            <label>
              Название
              <input
                value={entry.name}
                onChange={(e) => setEntry({ ...entry, name: e.target.value })}
              />
            </label>
            <div className="two">
              {macroKeys.map((k, i) => (
                <label key={k}>
                  {macroNames[i]}
                  <input
                    type="number"
                    min={0}
                    value={entry[k]}
                    onChange={(e) =>
                      setEntry({ ...entry, [k]: +e.target.value })
                    }
                  />
                </label>
              ))}
            </div>
            <Action
              run={async () => {
                await api(
                  "/nutrition/entries" + (editing ? "/" + entry.id : ""),
                  editing ? "PATCH" : "POST",
                  entry,
                );
                await refresh();
                setEntry(null);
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
