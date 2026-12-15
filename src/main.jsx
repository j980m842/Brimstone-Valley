import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import AnimationLayer from './animations/AnimationLayer';
import "./style.css";
import ErrorBoundary from "./bugReport/ErrorBoundary.jsx";
import { installErrorReporting } from "./bugReport/bugReport.js";

installErrorReporting();

const container = document.getElementById("root");

  if (!container) {
  // If #root is missing for any reason, create a fallback so the app can still mount.
  const fallback = document.createElement("div");
  fallback.id = "root";
  document.body.appendChild(fallback);
  console.warn('No element with id "root" found — created fallback #root.');
  const root = createRoot(fallback);
  root.render(
    <React.StrictMode>
      <ErrorBoundary><App /></ErrorBoundary>
    </React.StrictMode>
  );
  } else {
  const root = createRoot(container);
  root.render(
    <React.StrictMode>
      <ErrorBoundary>
        <AnimationLayer>
          <App />
        </AnimationLayer>
      </ErrorBoundary>
    </React.StrictMode>
  );
}