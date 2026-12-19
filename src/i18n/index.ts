import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import id from "./locales/id.json";

export const LANGUAGES = [
  { code: "id", label: "Bahasa Indonesia" },
  { code: "en", label: "English" },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]["code"];

const STORAGE_KEY = "qoreksian.language";

function isSupported(code: string | null | undefined): code is LanguageCode {
  return LANGUAGES.some((l) => l.code === code);
}

/** Saved choice first, then the OS language, then Indonesian. */
export function detectLanguage(): LanguageCode {
  const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
  if (isSupported(saved)) return saved;
  const system = globalThis.navigator?.language?.slice(0, 2).toLowerCase();
  return isSupported(system) ? system : "id";
}

export function setLanguage(code: LanguageCode) {
  globalThis.localStorage?.setItem(STORAGE_KEY, code);
  document.documentElement.lang = code;
  return i18n.changeLanguage(code);
}

const initial = detectLanguage();

void i18n.use(initReactI18next).init({
  resources: { id: { translation: id }, en: { translation: en } },
  lng: initial,
  fallbackLng: "id",
  interpolation: { escapeValue: false },
  initAsync: false,
});

if (typeof document !== "undefined") document.documentElement.lang = initial;

export default i18n;
