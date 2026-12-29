"use client";
import { useEffect } from "react";

export default function RegistrarPwa() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const jaControlado = Boolean(navigator.serviceWorker.controller);
    let recarregou = false;
    const aoTrocar = () => {
      // Service worker novo assumiu depois de uma atualizacao: recarrega
      // uma vez para a tela nao ficar com chunk/cache da versao anterior.
      if (!jaControlado || recarregou) return;
      recarregou = true;
      location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", aoTrocar);
    navigator.serviceWorker.register("/sw.js").then((registro) => registro.update().catch(() => { })).catch(() => { });
    return () => navigator.serviceWorker.removeEventListener("controllerchange", aoTrocar);
  }, []);
  return null;
}
