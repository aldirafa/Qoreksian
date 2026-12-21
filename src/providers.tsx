import type { ReactNode } from "react";
import { GradingProvider } from "./features/grading/session";
import { QueueProvider } from "./features/tasks/queue";
import { TasksProvider } from "./features/tasks/store";
import { AppStateProvider } from "./lib/app-state";
import { ThemeProvider } from "./lib/theme";

/** State shared by every page, kept above them so work goes on when the page changes. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <AppStateProvider>
        <GradingProvider>
          <TasksProvider>
            <QueueProvider>{children}</QueueProvider>
          </TasksProvider>
        </GradingProvider>
      </AppStateProvider>
    </ThemeProvider>
  );
}
