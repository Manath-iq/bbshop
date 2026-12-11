import {
  lazy,
  Suspense,
  Component,
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { motion, MotionConfig } from "motion/react";
import {
  House,
  LayoutGrid,
  FlaskConical,
  ReceiptText,
  UserRound,
  ArrowLeft,
  ShoppingBag,
} from "lucide-react";
import { qc, boot, tg, useCart, useNotice } from "./data";
import { rub } from "../shared/domain";
import { Home, Menu, Product } from "./shop";
const Mixer = lazy(() => import("./mix").then((m) => ({ default: m.Mixer })));
const Nutrition = lazy(() =>
  import("./personal").then((m) => ({ default: m.Nutrition })),
);
const ProfilePage = lazy(() =>
  import("./personal").then((m) => ({ default: m.ProfilePage })),
);
const WorkoutPage = lazy(() =>
  import("./personal").then((m) => ({ default: m.WorkoutPage })),
);
const Basket = lazy(() =>
  import("./orders").then((m) => ({ default: m.Basket })),
);
const Tracking = lazy(() =>
  import("./orders").then((m) => ({ default: m.Tracking })),
);
const OrderList = lazy(() =>
  import("./orders").then((m) => ({ default: m.OrderList })),
);
const Staff = lazy(() => import("./staff").then((m) => ({ default: m.Staff })));
const FirstVisitProfile = lazy(() => import("./profile-wizard").then((m) => ({ default: m.FirstVisitProfile })));
import "./style.css";
import { installHaptics } from "./haptics";
class Boundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: "" };
  static getDerivedStateFromError(e: Error) {
    return { error: e.message };
  }
  render() {
    return this.state.error ? (
      <div className="empty">
        <h2>Не удалось загрузить</h2>
        <p>{this.state.error}</p>
        <button className="cta" onClick={() => location.reload()}>
          Повторить
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
const tabs = [
  ["/", "Главная", House],
  ["/menu", "Меню", LayoutGrid],
  ["/mix", "Mix Lab", FlaskConical],
  ["/orders", "Заказы", ReceiptText],
  ["/profile", "Профиль", UserRound],
] as const;
function App() {
  useEffect(installHaptics, []);
  const { pathname: path, search } = useLocation(),
    nav = useNavigate(),
    user = useQuery({ queryKey: ["session"], queryFn: boot, retry: false }),
    cart = useCart(),
    notice = useNotice(),
    [online, setOnline] = useState(navigator.onLine);
  const initialNav = useRef(nav);
  const screen = useRef<HTMLDivElement>(null);
  const last = path.startsWith("/menu/"),
    tracking = path.startsWith("/orders/"),
    root = path === "/",
    immersive = last || path === "/mix";
  useLayoutEffect(() => {
    screen.current?.scrollTo(0, 0);
    if (search.includes("pickup=planned"))
      sessionStorage.setItem("bb-planned", "1");
  }, [path, search]);
  useEffect(() => {
    if (!notice.msg) return;
    const id = setTimeout(() => notice.show(""), 2000);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    const f = () => setOnline(navigator.onLine);
    window.addEventListener("online", f);
    window.addEventListener("offline", f);
    return () => {
      window.removeEventListener("online", f);
      window.removeEventListener("offline", f);
    };
  }, []);
  useEffect(() => {
    const wa = tg();
    if (!wa || !user.data) return;
    wa.ready();
    wa.expand();
    if (wa.isVersionAtLeast?.("7.7")) wa.disableVerticalSwipes?.();
    if (wa.isVersionAtLeast?.("8.0")) wa.requestFullscreen?.();
    const update = () => {
      if (wa.viewportHeight && wa.viewportHeight > 0)
        document.documentElement.style.setProperty(
          "--app-height",
          wa.viewportHeight + "px",
        );
      for (const k of ["top", "bottom"] as const)
        document.documentElement.style.setProperty(
          "--tg-" + k,
          Number(wa.safeAreaInset?.[k] || 0) +
            Number(wa.contentSafeAreaInset?.[k] || 0) +
            "px",
        );
    };
    update();
    const events = [
      "safeAreaChanged",
      "contentSafeAreaChanged",
      "viewportChanged",
      "fullscreenChanged",
    ];
    events.forEach((event) => wa.onEvent?.(event, update));
    const start = wa.initDataUnsafe?.start_param;
    if (start?.startsWith("order_"))
      initialNav.current("/orders/" + start.slice(6), { replace: true });
    return () => events.forEach((event) => wa.offEvent?.(event, update));
  }, [user.data]);
  useEffect(() => {
    const wa = tg();
    if (!wa || !user.data) return;
    const back = () => {
      if (history.state?.idx > 0) nav(-1);
      else nav("/");
    };
    if (root) wa.BackButton.hide();
    else wa.BackButton.show();
    wa.BackButton.onClick(back);
    return () => wa.BackButton.offClick(back);
  }, [root, nav, user.data]);
  if (!user.data)
    return (
      <main className="app">
        <div className="empty">
          <b className="brand">BB SHOP</b>
          {user.error ? (
            <>
              <p>{user.error.message}</p>
              <button className="cta" onClick={() => user.refetch()}>
                Повторить вход
              </button>
            </>
          ) : (
            <div className="skeleton" aria-label="Загружаем меню" />
          )}
        </div>
      </main>
    );
  const u = user.data;
  const showCartDock =
    cart.items.length > 0 &&
    !immersive &&
    !tracking &&
    !["/cart", "/checkout", "/staff"].includes(path);
  return (
    <main
      className={
        "app " +
        (path.startsWith("/staff") ? "staffapp " : "") +
        (immersive ? "immersive" : "") +
        (tracking ? " tracking-app" : "")
      }
    >
      <div ref={screen} className={"screen " + (showCartDock ? "hascart" : "")}>
        {!root && !immersive && (
          <header className="minihead">
            <button
              className="icon"
              aria-label="Назад"
              onClick={() => (history.state?.idx > 0 ? nav(-1) : nav("/"))}
            >
              <ArrowLeft size={17} />
            </button>
            <Link className="brand" to="/">
              BB SHOP
            </Link>
          </header>
        )}
        {!online && (
          <div role="status" className="error">
            Нет соединения. Последнее обновление ·{" "}
            {new Date(
              qc.getQueryState(["/orders"])?.dataUpdatedAt || Date.now(),
            ).toLocaleTimeString("ru")}
          </div>
        )}
        <Boundary key={path}>
          <Suspense
            fallback={<div className="skeleton" aria-label="Загружаем экран" />}
          >
            <motion.div
              className="route-page"
              key={path}
              initial={{ opacity: 0.75 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.18 }}
            >
              <Routes>
                <Route index element={<Home name={u.name} username={u.username} photoUrl={u.photoUrl} />} />
                <Route path="menu" element={<Menu />} />
                <Route path="menu/:slug" element={<Product />} />
                <Route path="mix" element={<Mixer />} />
                <Route path="cart" element={<Basket />} />
                <Route
                  path="checkout"
                  element={<Basket checkout trial={u.demo} />}
                />
                <Route path="orders" element={<OrderList demo={u.demo} />} />
                <Route path="orders/:id" element={<Tracking demo={u.demo} />} />
                <Route path="workout" element={<WorkoutPage />} />
                <Route
                  path="profile"
                  element={
                    <ProfilePage demo={u.demo} staff={u.role === "staff"} name={u.name} username={u.username} photoUrl={u.photoUrl} />
                  }
                />
                <Route path="nutrition" element={<Nutrition />} />
                <Route
                  path="staff"
                  element={<Staff demo={u.demo} staff={u.role === "staff"} />}
                />
                <Route path="*" element={<Link to="/">На главную</Link>} />
              </Routes>
            </motion.div>
          </Suspense>
        </Boundary>
        {root && <Suspense fallback={null}><FirstVisitProfile demo={u.demo} /></Suspense>}
      </div>
      {!immersive && !path.startsWith("/staff") && (
        <div className="dock">
          {showCartDock && (
            <Link className="cartdock" to="/cart">
              <ShoppingBag size={17} />
              Корзина · {cart.items.reduce((s, x) => s + x.qty, 0)}
              <b>{rub(cart.items.reduce((s, x) => s + x.price * x.qty, 0))}</b>
            </Link>
          )}
          <nav>
            {tabs.map(([url, label, Icon]) => {
              const active =
                path === url ||
                (url === "/orders" && path.startsWith("/orders/"));
              return (
                <Link
                  key={url}
                  aria-label={label}
                  aria-current={active ? "page" : undefined}
                  to={url}
                >
                  {active && (
                    <motion.i
                      layoutId="tab-pill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 35,
                      }}
                    />
                  )}
                  <Icon size={20} />
                  {active && <b>{label}</b>}
                </Link>
              );
            })}
          </nav>
        </div>
      )}
      {notice.msg && (
        <div className="toast" role="status">
          {notice.msg}
        </div>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={qc}>
    <BrowserRouter>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </BrowserRouter>
  </QueryClientProvider>,
);
