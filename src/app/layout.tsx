import type { Metadata, Viewport } from "next";
import { Poppins } from "next/font/google";
import "./globals.css";
import RegistrarPwa from "./registrar-pwa";
const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0f172a" };
export const metadata: Metadata = { title: "CodariaFood", description: "Sistema local para restaurante", manifest: "/manifest.webmanifest", appleWebApp: { capable: true, title: "CodariaFood", statusBarStyle: "black-translucent" }, icons: { icon: [{ url: "/api/icone?tamanho=192", sizes: "192x192", type: "image/png" }, { url: "/api/icone?tamanho=512", sizes: "512x512", type: "image/png" }], shortcut: "/api/icone?tamanho=192", apple: "/api/icone?tamanho=192" } };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR" className={poppins.variable}><body><RegistrarPwa />{children}</body></html>;
}
