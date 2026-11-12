// Tiny runtime i18n for game UI text. Language comes from the page (?lang=en|zh), default "en".
//   const { t, lang } = createI18n({ en: { title: "3D Bomberman", wins: "{name} wins!" }, zh: { title: "3D 炸弹人", wins: "{name} 获胜!" } });
//   hud.set("top", t("wins", { name }));
// Every key must exist in BOTH languages; missing keys fall back to English, then to the key itself.
import { pageParams } from "./app.js";

export const LANGS = ["en", "zh"];
export function currentLang() {
  const l = pageParams().lang;
  return LANGS.includes(l) ? l : "en";
}
export function createI18n(dict, lang = currentLang()) {
  const table = dict[lang] || {}, en = dict.en || {};
  const t = (key, vars) => {
    let s = table[key] ?? en[key] ?? key;
    if (vars) for (const k in vars) s = s.split(`{${k}}`).join(String(vars[k]));
    return s;
  };
  return { t, lang, has: (key) => key in table || key in en };
}
