import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { haptic } from "./haptics";
import { api, refresh, useNotice } from "./data";
import { Sheet, macroKeys, macroNames } from "./ui";
import { goals, profileSchema, type Profile } from "../shared/domain";

const blank: Profile = {
  adult: false,
  consent: true,
  formula: "",
  activity: "1.2",
  goal: goals[0],
  exclude: "",
  favorite: "",
};
const titles = [
  "Какая у тебя цель?",
  "Рост и вес",
  "Пол для расчёта",
  "Твоя активность",
  "Всё готово",
];
const activity = [
  {
    value: "1.2",
    label: "Низкая",
    description: "В основном сидячий день, мало движения",
  },
  {
    value: "1.5",
    label: "Умеренная",
    description: "Регулярные прогулки и тренировки",
  },
  {
    value: "1.7",
    label: "Высокая",
    description: "Много движения и интенсивные нагрузки",
  },
];

export function ProfileWizard({
  profile,
  demo,
  close,
}: {
  profile?: Profile | null;
  demo: boolean;
  close: () => void;
}) {
  const [p, set] = useState<Profile>(profile ?? blank);
  const [step, setStep] = useState(0);
  const [consent, agree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  const saving = useRef(false);
  const show = useNotice((s) => s.show);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  useEffect(() => {
    if (error) {
      errorMessage.current?.focus();
      haptic("error");
    }
  }, [error]);

  async function skip() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await api("/profile/onboarding/skip", "POST", {});
      await refresh();
      close();
    } catch {
      setError("Не удалось пропустить. Попробуйте ещё раз.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    setError("");
    if (step < 4) {
      setStep(step + 1);
      return;
    }
    const parsed = profileSchema.safeParse(p);
    if (!parsed.success) {
      setError(
        "Проверьте значения: рост 100–240 см, вес 35–250 кг, возраст 1–110 лет, ориентиры — положительные числа до 10 000.",
      );
      return;
    }
    if (!consent) {
      setError("Подтвердите сохранение профиля или нажмите «Пропустить».");
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      await api("/profile", "PUT", parsed.data);
      await refresh();
      close();
      show("Профиль сохранён");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить профиль");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <Sheet
      title="Твой профиль"
      open
      close={() => {
        void skip();
      }}
    >
      <form
        className="profile-wizard"
        onSubmit={submit}
        aria-labelledby="wizard-heading"
      >
        <div className="wizard-meta">
          <span>Шаг {step + 1} из 5</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void skip();
            }}
          >
            Пропустить
          </button>
        </div>
        <ol className="wizard-progress" aria-label="Шаги настройки профиля">
          {titles.map((title, index) => (
            <li
              key={title}
              aria-label={title}
              aria-current={index === step ? "step" : undefined}
              className={index <= step ? "reached" : ""}
            />
          ))}
        </ol>
        <h3 id="wizard-heading" ref={heading} tabIndex={-1}>
          {titles[step]}
        </h3>
        <p className="wizard-intro">
          {
            [
              "Поможем подобрать меню под твой ритм. Всё можно изменить позже.",
              "Необязательно. Эти данные нужны только для ориентиров питания.",
              "Используется для оценки энергии. Можно не указывать.",
              "Учитывай весь день, а не только время в зале.",
              "Проверь ответы. Сохраним их только с твоего согласия.",
            ][step]
          }
        </p>
        {demo && (
          <p className="wizard-demo">Демо · используйте вымышленные значения</p>
        )}
        <fieldset disabled={busy} className="wizard-fields">
          <legend className="sr-only">{titles[step]}</legend>
          {step === 0 && (
            <div className="wizard-options">
              {goals.map((goal) => (
                <label
                  key={goal}
                  className={p.goal === goal ? "is-selected" : ""}
                >
                  <input
                    type="radio"
                    name="goal"
                    value={goal}
                    checked={p.goal === goal}
                    onChange={() => set({ ...p, goal })}
                  />
                  <span>{goal}</span>
                </label>
              ))}
            </div>
          )}
          {step === 1 && (
            <>
              <div className="wizard-measures">
                {(["height", "weight"] as const).map((field) => (
                  <label key={field}>
                    {field === "height" ? "Рост, см" : "Вес, кг"}
                    <input
                      name={field}
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      min={field === "height" ? 100 : 35}
                      max={field === "height" ? 240 : 250}
                      placeholder={field === "height" ? "175" : "70"}
                      value={p[field] ?? ""}
                      onChange={(e) =>
                        set({
                          ...p,
                          [field]:
                            e.target.value === ""
                              ? undefined
                              : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  name="adult"
                  checked={p.adult}
                  onChange={(e) => set({ ...p, adult: e.target.checked })}
                />
                Мне есть 18 лет
              </label>
              <details className="wizard-extra">
                <summary>Возраст для расчёта · необязательно</summary>
                <label>
                  Возраст, лет
                  <input
                    name="age"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={110}
                    value={p.age ?? ""}
                    onChange={(e) =>
                      set({
                        ...p,
                        age:
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                      })
                    }
                  />
                </label>
                <p>
                  Без возраста не рассчитываем потребность в энергии. До 18 лет
                  доступны меню и обычные фильтры.
                </p>
              </details>
            </>
          )}
          {step === 2 && (
            <div className="wizard-options">
              {(
                [
                  ["", "Не указывать"],
                  ["+5", "Мужской"],
                  ["-161", "Женский"],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={label}
                  className={p.formula === value ? "is-selected" : ""}
                >
                  <input
                    type="radio"
                    name="formula"
                    checked={p.formula === value}
                    onChange={() => set({ ...p, formula: value })}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          )}
          {step === 3 && (
            <div className="wizard-options">
              {activity.map((option) => (
                <label
                  key={option.value}
                  className={p.activity === option.value ? "is-selected" : ""}
                >
                  <input
                    type="radio"
                    name="activity"
                    checked={p.activity === option.value}
                    onChange={() =>
                      set({
                        ...p,
                        activity: option.value as Profile["activity"],
                      })
                    }
                  />
                  <span>
                    {option.label}
                    <small>{option.description}</small>
                  </span>
                </label>
              ))}
            </div>
          )}
          {step === 4 && (
            <>
              <div className="wizard-summary">
                <Check size={22} />
                <strong>{p.goal}</strong>
                <p>
                  {p.height ? `${p.height} см` : "Рост не указан"} ·{" "}
                  {p.weight ? `${p.weight} кг` : "Вес не указан"}
                </p>
                <small>
                  {p.formula === "+5"
                    ? "Мужской"
                    : p.formula === "-161"
                      ? "Женский"
                      : "Пол не указан"}{" "}
                  · {activity.find((a) => a.value === p.activity)?.label}{" "}
                  активность
                </small>
              </div>
              <details className="wizard-extra">
                <summary>Предпочтения и свои ориентиры</summary>
                <label>
                  Любимая категория
                  <select
                    name="favorite"
                    value={p.favorite}
                    onChange={(e) => set({ ...p, favorite: e.target.value })}
                  >
                    {["", "Протеин", "Смузи", "Напитки", "Перекусы", "Еда"].map(
                      (value) => (
                        <option key={value} value={value}>
                          {value || "Любая"}
                        </option>
                      ),
                    )}
                  </select>
                </label>
                <label>
                  Исключить ингредиенты и аллергены
                  <input
                    name="exclude"
                    maxLength={200}
                    value={p.exclude}
                    onChange={(e) => set({ ...p, exclude: e.target.value })}
                  />
                </label>
                <p>Свои дневные ориентиры · необязательно</p>
                {([...macroKeys, "water"] as const).map((field, index) => (
                  <label key={field}>
                    {[...macroNames, "Вода, мл"][index]}
                    <input
                      name={field}
                      type="number"
                      min="0.1"
                      max="10000"
                      step="any"
                      value={p.targets?.[field] ?? ""}
                      onChange={(e) =>
                        set({
                          ...p,
                          targets: {
                            ...p.targets,
                            [field]:
                              e.target.value === ""
                                ? undefined
                                : Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                ))}
              </details>
              <label className="check">
                <input
                  type="checkbox"
                  name="consent"
                  checked={consent}
                  onChange={(e) => agree(e.target.checked)}
                />
                Согласен сохранить профиль
              </label>
            </>
          )}
        </fieldset>
        {error && (
          <p className="error" ref={errorMessage} tabIndex={-1} role="alert">
            {error}
          </p>
        )}
        <div className="wizard-actions">
          {step > 0 && (
            <button
              className="soft"
              type="button"
              disabled={busy}
              onClick={() => {
                setError("");
                setStep(step - 1);
              }}
            >
              <ArrowLeft size={16} /> Назад
            </button>
          )}
          <button className="cta" type="submit" disabled={busy}>
            {busy ? "Сохраняем…" : step === 4 ? "Сохранить" : "Далее"}
            {!busy && step < 4 && <ArrowRight size={16} />}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

export function FirstVisitProfile({ demo }: { demo: boolean }) {
  const onboarding = useQuery({
    queryKey: ["/profile/onboarding"],
    queryFn: () => api<{ dismissed: boolean }>("/profile/onboarding"),
    throwOnError: false,
  });
  const profile = useQuery({
    queryKey: ["/profile"],
    queryFn: () => api<Profile | null>("/profile"),
    throwOnError: false,
  });
  const [closed, setClosed] = useState(false);
  if (
    closed ||
    onboarding.isError ||
    profile.isError ||
    !onboarding.data ||
    onboarding.data.dismissed ||
    profile.isPending ||
    profile.data
  )
    return null;
  return <ProfileWizard demo={demo} close={() => setClosed(true)} />;
}
