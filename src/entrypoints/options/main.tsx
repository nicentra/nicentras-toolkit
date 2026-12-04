import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "../../ui/page.css";
import "./style.css";

const root = document.getElementById("root");
if (!root) throw new Error("The options page has no #root to render into.");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
