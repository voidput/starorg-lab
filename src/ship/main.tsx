// Ship pages entry (ship.html): shared fonts + theme, then the page.
import "../ui/fonts.ts";
import "../ui/theme.css";
import "./ship.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { mountFooter } from "../footer.ts";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

mountFooter();
