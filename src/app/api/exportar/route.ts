import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "node:fs";
import { caminhoBanco, db, pagamentosComFormas, usuarioDaRequisicao } from "@/lib/db";

const csv = (valor: unknown) => `"${String(valor ?? "").replace(/"/g, '""')}"`;
const reais = (centavos: number) => (centavos / 100).toFixed(2).replace(".", ",");

export async function GET(req: NextRequest) {
  const usuario = usuarioDaRequisicao(req);
  if (!usuario) return NextResponse.json({ erro: "Faça login" }, { status: 401 });
  if (usuario.papel !== "dono") return NextResponse.json({ erro: "Só o dono pode exportar" }, { status: 403 });
  const tipo = req.nextUrl.searchParams.get("tipo") || "csv";
  const periodo = req.nextUrl.searchParams.get("periodo") || "30";
  const dias = periodo === "hoje" ? 1 : periodo === "7" ? 7 : 30;
  const inicio = new Date();
  inicio.setHours(0, 0, 0, 0);
  inicio.setDate(inicio.getDate() - (dias - 1));
  if (tipo === "backup") {
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    const arquivo = readFileSync(caminhoBanco);
    return new NextResponse(arquivo, { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="codariafood-backup-${new Date().toISOString().slice(0, 10)}.db"` } });
  }
  if (tipo !== "csv") return NextResponse.json({ erro: "Exportação desconhecida" }, { status: 400 });
  const pagamentos = pagamentosComFormas(inicio.toISOString()).reverse();
  const despesas = db.prepare("SELECT * FROM despesas WHERE vencimento>=? ORDER BY vencimento,id").all(inicio.toISOString().slice(0, 10)) as any[];
  const linhas = [["tipo", "data", "mesa", "descricao", "forma", "subtotal", "desconto", "acrescimo", "total", "troco", "quem"].join(";")];
  for (const pagamento of pagamentos) {
    const formas = pagamento.formas.map((f: any) => `${f.forma} ${reais(f.valor_centavos)}`).join(" + ");
    linhas.push(["pagamento", pagamento.criado_em, pagamento.mesa_numero, "", formas, reais(pagamento.subtotal_centavos), reais(pagamento.desconto_centavos), reais(pagamento.acrescimo_centavos), reais(pagamento.total_centavos), pagamento.troco_centavos ? reais(pagamento.troco_centavos) : "", pagamento.usuario_nome || ""].map(csv).join(";"));
  }
  for (const despesa of despesas) linhas.push(["despesa", despesa.vencimento, "", despesa.descricao, despesa.paga ? "paga" : "a pagar", "", "", "", reais(despesa.valor_centavos), "", ""].map(csv).join(";"));
  return new NextResponse("\ufeff" + linhas.join("\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="codariafood-financeiro-${periodo}.csv"` } });
}
