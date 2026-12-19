import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LANGUAGES, type LanguageCode, setLanguage } from "@/i18n";

export function LanguageSelect() {
  const { t, i18n } = useTranslation();

  return (
    <Select value={i18n.language} onValueChange={(v) => void setLanguage(v as LanguageCode)}>
      <SelectTrigger aria-label={t("settings.language")} className="w-52">
        <Languages />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {LANGUAGES.map((l) => (
          <SelectItem key={l.code} value={l.code}>
            {l.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
