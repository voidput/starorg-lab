// Dev-only demo of the list kit (dev/ui-kit.html, served by `npm run dev` at /dev/ui-kit.html). Not a build input,
// not in the nav. Guide: docs/ui-kit.md.
import "../ui/fonts.ts";
import "../ui/theme.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { KitDemo } from "./KitDemo.tsx";

createRoot(document.getElementById("root")!).render(<StrictMode><KitDemo /></StrictMode>);
