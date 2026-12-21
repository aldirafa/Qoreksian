import { Plus, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AddressChoice } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { FeedbackStylePicker } from "./feedback-style-picker";
import { addressFor, useGrading } from "./session";

export const LANGUAGES = [
  "Bahasa Indonesia",
  "Bahasa Inggris",
  "Bahasa Arab",
  "Bahasa Jawa",
  "Bahasa Sunda",
  "Bahasa Mandarin",
  "Bahasa Jepang",
  "Bahasa Korea",
  "Bahasa Jerman",
  "Bahasa Prancis",
  "Bahasa Belanda",
  "Bahasa Spanyol",
];

/** A free-text language field with common languages suggested. */
export function LanguageInput({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm" htmlFor={id}>
      <span className="font-medium">{label}</span>
      <Input
        id={id}
        list={`${id}-list`}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-56"
      />
      <datalist id={`${id}-list`}>
        {LANGUAGES.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
    </label>
  );
}

const ADDRESS: AddressChoice[] = ["nama", "kamu", "anda", "custom"];

/** `forClass`: the options of a class task, where each student has their own name. */
export function OptionsSection({ disabled, forClass }: { disabled?: boolean; forClass?: boolean }) {
  const { t } = useTranslation();
  const { settings, update, job } = useGrading();
  const grading = job?.kind === "grade" || job?.kind === "feedback";
  return (
    <fieldset className="flex flex-col gap-6" disabled={grading || disabled}>
      <FeedbackStylePicker value={settings.style} onChange={(style) => update({ style })} />

      <div className="flex flex-col gap-2">
        <p className="font-medium">{t("options.address")}</p>
        <p className="text-muted-foreground text-sm">{t("options.addressDesc")}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {ADDRESS.map((a) => (
            <label key={a} className="flex items-center gap-2">
              <input
                type="radio"
                name="address"
                className="accent-primary"
                checked={settings.address === a}
                onChange={() => update({ address: a })}
              />
              {t(`options.addresses.${a}`)}
            </label>
          ))}
          {settings.address === "custom" && (
            <Input
              aria-label={t("options.customAddress")}
              placeholder={t("options.customAddressPlaceholder")}
              value={settings.customAddress}
              onChange={(e) => update({ customAddress: e.target.value })}
              className="w-48"
            />
          )}
        </div>
        <p className="text-muted-foreground text-xs">
          {forClass && settings.address === "nama"
            ? t("options.addressEachName")
            : t("options.addressPreview", { word: addressFor(settings) })}
          {!forClass &&
            settings.address === "nama" &&
            !settings.studentName.trim() &&
            ` ${t("options.noNameYet")}`}
        </p>
      </div>

      <LanguageInput
        id="feedback-language"
        label={t("options.feedbackLanguage")}
        value={settings.feedbackLanguage}
        onChange={(feedbackLanguage) => update({ feedbackLanguage })}
      />

      <KeywordsInput />

      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-1 accent-primary"
          checked={settings.consistency}
          onChange={(e) => update({ consistency: e.target.checked })}
        />
        <span className="flex flex-col gap-1">
          <span className="font-medium">{t("options.consistency")}</span>
          <span className="text-muted-foreground">{t("options.consistencyDesc")}</span>
          <span>
            <span className="font-medium text-amber-700 dark:text-amber-400">
              {t("feedback.risks")}:
            </span>{" "}
            {t("options.consistencyRisk")}
          </span>
        </span>
      </label>
    </fieldset>
  );
}

function KeywordsInput() {
  const { t } = useTranslation();
  const { settings, update } = useGrading();
  const [draft, setDraft] = useState("");

  function add() {
    const words = draft
      .split(/[,;\n]/)
      .map((w) => w.trim())
      .filter((w) => w && !settings.keywords.some((k) => k.toLowerCase() === w.toLowerCase()));
    if (words.length) update({ keywords: [...settings.keywords, ...words] });
    setDraft("");
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="font-medium text-base">
        {t("options.keywords")}{" "}
        <span className="font-normal text-muted-foreground text-sm">({t("common.optional")})</span>
      </p>
      <p className="text-muted-foreground">{t("options.keywordsDesc")}</p>
      <p>
        <span className="font-medium text-amber-700 dark:text-amber-400">
          {t("feedback.risks")}:
        </span>{" "}
        {t("options.keywordsRisk")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={t("options.keywordAdd")}
          placeholder={t("options.keywordPlaceholder")}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          className="w-64"
        />
        <Button variant="outline" size="sm" disabled={!draft.trim()} onClick={add}>
          <Plus />
          {t("options.keywordAdd")}
        </Button>
      </div>
      {settings.keywords.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {settings.keywords.map((k) => (
            <li
              key={k}
              className={cn(
                "flex items-center gap-1 rounded-full border bg-muted py-0.5 pr-1 pl-3",
              )}
            >
              {k}
              <button
                type="button"
                className="rounded-full p-0.5 hover:bg-accent"
                aria-label={t("options.keywordRemove", { keyword: k })}
                onClick={() => update({ keywords: settings.keywords.filter((x) => x !== k) })}
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
