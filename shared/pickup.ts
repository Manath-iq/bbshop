import { dateKey, type Snapshot } from "./domain";
const MIN = 60000;
export function pickupPlan(
  items: Pick<Snapshot, "qty" | "prepMin" | "prepMax">[],
  busy: { start: number; eta: number }[],
  settings: { opens: number; closes: number; buffer: number; closed: number },
  requested: number | null,
  now = Date.now(),
) {
  const work =
      items.reduce((s, x) => s + x.qty * x.prepMax, settings.buffer) * MIN,
    minWork =
      items.reduce((s, x) => s + x.qty * x.prepMin, settings.buffer) * MIN;
  const midnight = Date.parse(dateKey(now) + "T00:00:00+03:00"),
    slots: number[] = [];
  const free = (start: number, end: number) =>
    busy.every((b) => start >= b.eta || end <= b.start);
  let asap = 0;
  if (!settings.closed)
    for (let day = 0; day < 2; day++) {
      const open = midnight + day * 86400000 + settings.opens * 60 * MIN,
        close = midnight + day * 86400000 + settings.closes * 60 * MIN;
      if (day === 0 && now >= open) {
        let start = Math.ceil(now / MIN) * MIN;
        for (const b of busy)
          if (start < b.eta && start + work > b.start) start = b.eta;
        if (start + work <= close) asap = start + work;
      }
      for (let end = open + 10 * MIN; end <= close; end += 10 * MIN)
        if (end - work >= Math.max(now, open) && free(end - work, end))
          slots.push(end);
    }
  const eta =
    requested === null ? asap : slots.includes(requested) ? requested : 0;
  return { work, minWork, slots, asap, eta };
}
