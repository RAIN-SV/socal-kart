// Item Kart — the 8 drivers (4 karts × 2 drivers) flattened from shared/theme.js ROSTER. DO NOT EDIT.
import { ROSTER } from "./theme.js";

/** DRIVERS[i] = { name, slogan, personality, color, kart (ROSTER index), seat (0 main / 1 co-driver), id }. */
export const DRIVERS = ROSTER.flatMap((kart, k) => (kart.drivers || []).map((d, seat) => ({ ...d, kart: k, seat }))).map((d, id) => ({ ...d, id }));
export const driver = (i) => DRIVERS[i] ?? DRIVERS[0];
export const kartOf = (i) => ROSTER[driver(i).kart] ?? ROSTER[0];
/** Default picks: humans start with the hero kart's drivers, bots with the rivals' main drivers. */
export const HUMAN_PREF = [...DRIVERS].sort((a, b) => (a.kart === 0 ? 0 : 1) - (b.kart === 0 ? 0 : 1) || a.seat - b.seat || a.kart - b.kart).map((d) => d.id);
export const BOT_PREF = [...DRIVERS].sort((a, b) => (a.kart === 0 ? 1 : 0) - (b.kart === 0 ? 1 : 0) || a.seat - b.seat || a.kart - b.kart).map((d) => d.id);
