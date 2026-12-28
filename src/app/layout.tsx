import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import "./globals.css";
import RegistrarPwa from "./registrar-pwa";
const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });
export const metadata: Metadata = { title: "CodariaFood", description: "Sistema local para restaurante", manifest: "/manifest.webmanifest", themeColor: "#0f172a", appleWebApp: { capable: true, title: "CodariaFood", statusBarStyle: "black-translucent" }, icons: { icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }, { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }], shortcut: "/icons/icon-192.png", apple: "/icons/icon-192.png" } };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR" className={poppins.variable}><body><RegistrarPwa />{children}</body></html>;
}
