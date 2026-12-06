// Snares page entry (snares.html): shared fonts + theme, the planner, then the lab footer.
import "../ui/fonts.ts";
import "../ui/theme.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App, STACKED_QUERY } from "./App";
import { mountFooter } from "../footer.ts";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The Fankit mark and trademark notice must stay on screen (docs/snares/decisions/star-citizen-fankit-compliance.md).
// The map workspace fills the window, so on a wide screen the footer is docked to the bottom of the viewport
// and the workspace keeps clear of it (--ftr). On a phone the page scrolls and the footer ends it.
mountFooter({ dock: !window.matchMedia(STACKED_QUERY).matches });
