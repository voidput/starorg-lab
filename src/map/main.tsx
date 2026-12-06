// Game map (map.html): placeholder until the map page lands.
import "../ui/fonts.ts";
import "../ui/theme.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppBar } from "../ui/AppBar.tsx";
import { mountFooter } from "../footer.ts";

createRoot(document.getElementById("root")!).render(<StrictMode><AppBar page="map" title="Map" /></StrictMode>);
mountFooter();
