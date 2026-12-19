import { useTranslation } from "react-i18next";
import { FEEDBACK_STYLES, type FeedbackStyle } from "@/features/grading/feedback-style";
import { cn } from "@/lib/utils";

/** Lets the teacher choose short or detailed feedback, with what each costs and gives. */
export function FeedbackStylePicker({
  value,
  onChange,
  disabled,
}: {
  value: FeedbackStyle;
  onChange: (style: FeedbackStyle) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend className="mb-1 font-medium">{t("feedback.title")}</legend>
      <p className="mb-2 text-muted-foreground text-sm">{t("feedback.desc")}</p>
      <div className="grid gap-3 md:grid-cols-2">
        {FEEDBACK_STYLES.map((style) => (
          <label
            key={style}
            className={cn(
              "flex cursor-pointer flex-col gap-2 rounded-lg border p-4 text-sm transition-colors",
              "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
              value === style ? "border-primary bg-accent" : "hover:bg-accent/50",
              disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <span className="flex items-center gap-2 font-medium text-base">
              <input
                type="radio"
                name="feedback-style"
                value={style}
                checked={value === style}
                onChange={() => onChange(style)}
                className="accent-primary"
              />
              {t(`feedback.${style}.name`)}
            </span>
            <span className="text-muted-foreground">{t(`feedback.${style}.summary`)}</span>
            <span>
              <span className="font-medium text-green-700 dark:text-green-400">
                {t("feedback.benefits")}:
              </span>{" "}
              {t(`feedback.${style}.benefits`)}
            </span>
            <span>
              <span className="font-medium text-amber-700 dark:text-amber-400">
                {t("feedback.risks")}:
              </span>{" "}
              {t(`feedback.${style}.risks`)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
