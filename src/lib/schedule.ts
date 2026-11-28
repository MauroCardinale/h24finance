/** Time-zone aware scheduling of the morning brief. Pure functions, unit-tested. */

export interface LocalParts {
  date: string; // YYYY-MM-DD
  minutes: number; // minutes since local midnight
  weekday: number; // 0 = Sunday … 6 = Saturday
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function localParts(now: Date, timeZone: string): LocalParts {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    weekday: WEEKDAYS.indexOf(parts.weekday),
  };
}

export function parseBriefTime(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export interface MorningPlan {
  due: boolean;
  localDate: string;
  weekend: boolean;
  windowHours: number;
}

/**
 * Is the morning brief due? It is due once the local time has passed the chosen
 * time (e.g. 07:00 Europe/Rome). The caller checks that today's brief does not exist yet.
 * Window: 24h on weekdays, 72h on Monday (covers the weekend), 48h on weekends.
 */
export function morningPlan(now: Date, timeZone: string, briefTime: string): MorningPlan {
  const p = localParts(now, timeZone);
  const weekend = p.weekday === 0 || p.weekday === 6;
  const windowHours = weekend ? 48 : p.weekday === 1 ? 72 : 24;
  return {
    due: p.minutes >= parseBriefTime(briefTime),
    localDate: p.date,
    weekend,
    windowHours,
  };
}
