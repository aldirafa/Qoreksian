import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./i18n";
import "./index.css";
import App from "./App";
import { GradingProvider } from "./features/grading/session";
import { AppStateProvider } from "./lib/app-state";
import { ThemeProvider } from "./lib/theme";

const root = document.getElementById("root");
if (!root) throw new Error("#root element missing from index.html");

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      <AppStateProvider>
        <GradingProvider>
          <App />
        </GradingProvider>
      </AppStateProvider>
    </ThemeProvider>
  </StrictMode>,
);
