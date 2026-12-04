import { NativeIdentityGuard } from "./features/tracks/NativeIdentityGuard";
import { Capacitor } from "@capacitor/core";
import React from "react";
import { createRoot } from "react-dom/client";
import { DiaryProvider } from "./lib/store";
import { DiaryApp } from "./App";
import "./styles.css";
document.documentElement.dataset.theme =
  localStorage.getItem("td-theme") || "pink";
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <DiaryProvider>
      <NativeIdentityGuard />
      <DiaryApp />
    </DiaryProvider>
  </React.StrictMode>,
);
if (!Capacitor.isNativePlatform() && import.meta.env.PROD && "serviceWorker" in navigator)
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register(import.meta.env.BASE_URL + "sw.js")
      .catch(() => {});
  });
