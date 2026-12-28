import { NextRequest, NextResponse } from "next/server";
import { ICONE_FOOD_192, ICONE_FOOD_512 } from "@/lib/icone-food";

export function GET(req: NextRequest) {
  const tamanho = req.nextUrl.searchParams.get("tamanho");
  const base64 = tamanho === "192" ? ICONE_FOOD_192 : ICONE_FOOD_512;
  return new NextResponse(Buffer.from(base64, "base64"), {
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
