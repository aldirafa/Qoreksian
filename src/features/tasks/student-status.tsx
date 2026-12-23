import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import type { StudentStatus } from "./task";

const VARIANT: Record<
  StudentStatus,
  "secondary" | "warning" | "success" | "outline" | "destructive"
> = {
  toRead: "secondary",
  readCheck: "warning",
  empty: "outline",
  tooLong: "destructive",
  pending: "secondary",
  needsCheck: "warning",
  done: "outline",
  checked: "success",
};

export function StatusBadge({ status, grading }: { status: StudentStatus; grading?: boolean }) {
  const { t } = useTranslation();
  if (grading)
    return (
      <Badge variant="default">
        {t(status === "toRead" ? "students.statuses.reading" : "students.statuses.grading")}
      </Badge>
    );
  return <Badge variant={VARIANT[status]}>{t(`students.statuses.${status}`)}</Badge>;
}
