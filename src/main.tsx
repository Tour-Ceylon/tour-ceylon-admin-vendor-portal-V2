
  import { createRoot } from "react-dom/client";
  import App from "./app/App.tsx";
  import "./styles/index.css";

  // Prevent touchpad/mouse-wheel scrolling from silently changing focused number inputs anywhere in the portal.
  document.addEventListener(
    "wheel",
    () => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement && el.type === "number") {
        el.blur();
      }
    },
    { passive: true },
  );

  createRoot(document.getElementById("root")!).render(<App />);
  