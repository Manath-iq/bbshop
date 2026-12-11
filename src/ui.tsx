import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion, animate, useReducedMotion } from "motion/react";
import { Drawer } from "vaul";
import { ArrowUpRight, Plus, Clock3, X, Check } from "lucide-react";
import { rub, type Food, type Macro } from "../shared/domain";
import { ingredientText, useCart, useNotice } from "./data";
import { haptic } from "./haptics";
export const picture = (id: string) =>
  "/images/" + (id === "mix" ? "lab" : id) + ".webp";
export function Sheet({
  title,
  children,
  open,
  close,
}: {
  title: string;
  children: ReactNode;
  open: boolean;
  close: () => void;
}) {
  return (
    <Drawer.Root
      repositionInputs={false}
      open={open}
      onOpenChange={(v) => !v && close()}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="overlay" />
        <Drawer.Content className="sheet" aria-describedby={undefined}>
          <div className="handle" />
          <div className="row">
            <Drawer.Title>{title}</Drawer.Title>
            <Drawer.Close className="icon" aria-label="Закрыть">
              <X />
            </Drawer.Close>
          </div>
          <div className="sheetbody" data-vaul-no-drag>
            {children}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
export function Action({
  children,
  run,
  disabled = false,
  className = "cta",
}: {
  children: ReactNode;
  run: () => unknown;
  disabled?: boolean;
  className?: string;
}) {
  const [busy, set] = useState(false),
    [error, err] = useState(""),
    lock = useRef(false);
  return (
    <>
      <button
        className={className}
        disabled={disabled || busy}
        onClick={async () => {
          if (lock.current) return;
          lock.current = true;
          set(true);
          err("");
          try {
            await run();
          } catch (e) {
            haptic("error");
            err(e instanceof Error ? e.message : "Проверьте соединение");
          } finally {
            lock.current = false;
            set(false);
          }
        }}
      >
        {busy ? "Подождите…" : children}
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}
export function Ticker({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null),
    prev = useRef(value),
    reduce = useReducedMotion();
  useEffect(() => {
    const a = animate(prev.current, value, {
      duration: reduce ? 0 : 0.24,
      onUpdate: (n) => {
        if (ref.current)
          ref.current.textContent = String(Math.round(n * 10) / 10);
      },
    });
    prev.current = value;
    return () => a.stop();
  }, [value, reduce]);
  return <span ref={ref}>{Math.round(value * 10) / 10}</span>;
}
export const macroKeys = ["kcal", "protein", "fat", "carbs"] as const;
export const macroNames = ["Ккал", "Белки", "Жиры", "Углеводы"];
export function Macros({ food, factor = 1 }: { food: Macro; factor?: number }) {
  return (
    <div className="macros">
      {macroKeys.map((k, i) => (
        <div key={k}>
          <strong>
            <Ticker value={food[k] * factor} />
            {i > 0 && <small> г</small>}
          </strong>
          <span>{macroNames[i]}</span>
        </div>
      ))}
    </div>
  );
}
export function Head({
  title,
  eyebrow,
  side,
}: {
  title: string;
  eyebrow?: string;
  side?: ReactNode;
}) {
  return (
    <div className="pagehead">
      {eyebrow && <small>{eyebrow}</small>}
      <div className="row">
        <h1>{title}</h1>
        {side}
      </div>
    </div>
  );
}
export function Section({ title, to }: { title: string; to?: string }) {
  return (
    <div className="row section">
      <h2>{title}</h2>
      {to && (
        <Link className="smalllink" to={to}>
          Все <ArrowUpRight size={15} />
        </Link>
      )}
    </div>
  );
}
export function UserAvatar({ name, photoUrl }: { name: string; photoUrl?: string }) {
  const [failedPhotos, setFailedPhotos] = useState<string[]>([]);
  const sources = photoUrl ? [photoUrl, "/api/me/avatar"] : [];
  const source = sources.find((url) => !failedPhotos.includes(url));
  return source
    ? <img className="user-avatar" src={source} width={30} height={30} alt="" referrerPolicy="no-referrer" onError={() => setFailedPhotos((failed) => [...failed, source])} />
    : <span className="profile-avatar user-avatar" aria-hidden="true">{Array.from(name.trim())[0]?.toUpperCase() || "Г"}</span>;
}
export function Chips({
  values,
  value,
  onChange,
}: {
  values: string[];
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <div className="chips">
      {values.map((s) => (
        <button
          key={s}
          aria-pressed={s === value}
          className={s === value ? "selected" : ""}
          onClick={() => onChange(s)}
        >
          {s}
        </button>
      ))}
    </div>
  );
}
export function Card({ f, reason }: { f: Food; reason?: string }) {
  const add = useCart((s) => s.add),
    show = useNotice((s) => s.show),
    [added, set] = useState(false);
  return (
    <article className="foodcard">
      <Link to={"/menu/" + f.id}>
        <img
          width={314}
          height={314}
          src={picture(f.id)}
          alt={f.name}
          loading="lazy"
        />
        <span className="time">
          <Clock3 size={12} />
          {f.prepMin}–{f.prepMax} мин
        </span>
        <div className="foodinfo">
          <small>
            {f.size} {f.unit} · {f.kcal} ккал
          </small>
          <h3>{f.name}</h3>
          <p>{ingredientText(reason || f.composition)}</p>
          <small>{f.protein} г белка</small>
        </div>
      </Link>
      <div className="row foodprice">
        <b>{rub(f.price)}</b>
        <motion.button
          whileTap={{ scale: 0.88 }}
          className="circle"
          aria-label={"Добавить " + f.name}
          disabled={!f.available}
          onClick={() => {
            try {
              add({ id: f.id, qty: 1, name: f.name, price: f.price });
              set(true);
              setTimeout(() => set(false), 900);
              show("Добавлено в корзину");
            } catch (e) {
              show(String(e));
            }
          }}
        >
          {!f.available ? (
            "Нет"
          ) : added ? (
            <Check size={18} />
          ) : (
            <Plus size={18} />
          )}
        </motion.button>
      </div>
    </article>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
