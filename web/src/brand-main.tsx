import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import MoltPreview from "./pages/MoltPreview";
import "./styles.css";

/**
 * Brand session's own entry (brand.html) — the MoltIntro/MoltLoader bench.
 * Testing only, never shipped. App.tsx is the report session's file and
 * must not import the preview; keep it that way.
 */
const root = document.getElementById("root");
if (!root) throw new Error("#root missing from brand.html");

createRoot(root).render(
  <StrictMode>
    <MoltPreview />
  </StrictMode>,
);
