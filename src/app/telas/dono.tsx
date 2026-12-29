import { useEffect, useState } from "react";
import { formatarTelefone, mascaraIdentificador, mascaraTelefone } from "@/lib/telefone";

export default function TelaDono({ ctx }: { ctx: any }) {
  const { configSecao, abrirCopiaNuvem, abrirPrimeiroUso, abrirCozinha, estado, papel, aba, setAba, fila, cartaoPedido, mesasVisiveis, mesaSelecionada, setMesaSelecionada, setRascunho, setItemMontando, agir, mesaAtual, totalMesa, mostrarComanda, pedidosDaMesa, abrirNovoPedidoPdv, modalNovoPedidoPdv, reais, hora, estadosMesa, areas, setAreas, item, setItem, categoria, setCategoria, config, setConfig, pessoa, setPessoa, papeis, modalMesaGarcom, abrirCheckoutPdv, imprimirComandaMesa, nomeMesa, estadoNome, aguardandoNome, liberarBotao, liberadaMensagem, abrirBotao, referenciaComanda, controlaEstoque, rotuloEstoque } = ctx;
  const dono = papel === "dono";
  const garcom = false;
  const [periodo, setPeriodo] = useState("hoje");
  const [caixaForm, setCaixaForm] = useState({ fundo: "", couvert: "", tipo: "sangria", valor: "", motivo: "", informado: "" });
  const [balcaoNome, setBalcaoNome] = useState("");
  const [entregaForm, setEntregaForm] = useState({ nome: "", telefone: "", endereco: "" });
  const [despesaForm, setDespesaForm] = useState({ descricao: "", valor: "", vencimento: new Date().toISOString().slice(0, 10) });
  const [modal, setModal] = useState<string | null>(null);
  const [confirmarRemover, setConfirmarRemover] = useState<number | null>(null);
  const [confirmarRestauracao, setConfirmarRestauracao] = useState(false);
  const [confirmarRestauracaoTabelas, setConfirmarRestauracaoTabelas] = useState(false);
  const [copiasNuvem, setCopiasNuvem] = useState<any[] | null>(null);
  const [copiaEscolhida, setCopiaEscolhida] = useState("");
  const [carregandoCopias, setCarregandoCopias] = useState(false);
  const [paginaCopias, setPaginaCopias] = useState(0);
  const [paginaPendentes, setPaginaPendentes] = useState(0);
  const [paginaHistorico, setPaginaHistorico] = useState(0);
  const [suporteAberto, setSuporteAberto] = useState(false);
  const [suporteLiberado, setSuporteLiberado] = useState(false);
  const tamanhoCopia = (bytes: number) => !bytes ? "tamanho não registrado" : bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const verCopiasNuvem = async () => {
    setCarregandoCopias(true);
    const dados = await agir({ acao: "listar_copias_nuvem" }, "Cópias guardadas conferidas");
    setCarregandoCopias(false);
    if (dados) {
      const copias = Array.isArray(dados.copias_nuvem) ? dados.copias_nuvem : [];
      setCopiasNuvem(copias);
      setPaginaCopias(0);
      const outra = copias.find((copia: any) => !copia.deste_computador);
      setCopiaEscolhida((outra || copias[0])?.chave || "");
    }
  };
  useEffect(() => {
    if (!abrirCopiaNuvem) return;
    setModal("config-sincronia");
    verCopiasNuvem();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirCopiaNuvem]);
  const [confirmarZero, setConfirmarZero] = useState(false);
  const [senhaMestre, setSenhaMestre] = useState("");
  const [novaSenhaMestre, setNovaSenhaMestre] = useState("");
  const liberarSuporte = async () => {
    const dados = await agir(config.senha_mestre_definida === "sim" ? { acao: "verificar_senha_mestre", senha_mestre: senhaMestre } : { acao: "verificar_senha_mestre", nova_senha_mestre: senhaMestre }, "Suporte Codaria liberado");
    if (dados?.suporte_liberado) setSuporteLiberado(true);
  };
  const campoSenhaMestreConfirmacao = !suporteLiberado
    ? <label style={{ minWidth: 220 }}>{config.senha_mestre_definida === "sim" ? "Senha mestre da Codaria" : "Definir a senha mestre da Codaria (mínimo 8 caracteres)"}<input type="password" autoComplete="off" name="codariafood-senha-mestre-confirmacao" data-lpignore="true" data-1p-ignore="true" placeholder={config.senha_mestre_definida === "sim" ? "Só a Codaria confirma" : "Este caixa ainda não tem senha mestre"} value={senhaMestre} onChange={(e) => setSenhaMestre(e.target.value)} /></label>
    : null;
  const credencialMestre = config.senha_mestre_definida === "sim" ? { senha_mestre: senhaMestre } : { nova_senha_mestre: senhaMestre };
  const [metodoCobranca, setMetodoCobranca] = useState("ambos");
  const [tabletMesa, setTabletMesa] = useState("");
  const [tabletLink, setTabletLink] = useState("");
  const statusCobranca = estado.pagamentos?.cobranca?.status || "";
  const statusAssinatura = estado.assinatura?.mensalidade_status || "";
  const mesmaCompetencia = !estado.pagamentos?.cobranca?.competencia || !estado.assinatura?.competencia || estado.pagamentos.cobranca.competencia === estado.assinatura.competencia;
  const quitada = ["paga", "paga_externa", "assinatura_ativa"].find((status) => status === statusAssinatura || (mesmaCompetencia && status === statusCobranca)) || "";
  const statusMensalidade = quitada || statusAssinatura || statusCobranca;
  const mensalidadeQuitada = Boolean(quitada);
  const cobrancaEncerrada = ["substituida", "cancelada", "encerrada"].includes(statusMensalidade);
  const modoPagamento = estado.assinatura?.modo_pagamento || estado.pagamentos?.cobranca?.modo_pagamento || "";
  const linkPagar = mensalidadeQuitada ? "" : estado.pagamentos?.cobranca?.pagavel === false ? estado.assinatura?.link_pagamento || "" : estado.pagamentos?.cobranca?.link_pagamento || estado.assinatura?.link_pagamento || "";
  const mensagemMensalidade = statusMensalidade === "paga" || statusMensalidade === "paga_externa" ? "Mensalidade paga. Não precisa pagar de novo." : statusMensalidade === "assinatura_ativa" ? "Cartão cadastrado e assinatura ativa. Não precisa pagar de novo." : statusMensalidade === "substituida" ? "Esta cobrança foi substituída e não deve ser paga. Toque em Pagar para ver a cobrança atual desta mensalidade." : statusMensalidade === "cancelada" || statusMensalidade === "encerrada" ? "Esta cobrança foi cancelada e não deve ser paga. Toque em Pagar para ver a cobrança atual desta mensalidade." : statusMensalidade === "aguardando_assinatura" || statusMensalidade === "aguardando_autorizacao" ? "Falta cadastrar o cartão para ativar a assinatura." : ["aguardando_pagamento", "aguardando", "atrasada", "vencida", "inadimplente"].includes(statusMensalidade) && linkPagar ? "Cobrança pronta, aguardando pagamento." : modoPagamento === "recorrente" ? "Pagamento recorrente no cartão. Toque em Pagar para cadastrar o cartão." : "Toque em Pagar para gerar a cobrança desta mensalidade. Repetir não duplica.";
  const listaCobrancas: any[] = Array.isArray(estado.pagamentos?.cobrancas) ? estado.pagamentos.cobrancas : [];
  const statusPagos = ["paga", "paga_externa"];
  const statusEncerrados = ["substituida", "cancelada", "encerrada"];
  const ordenaVencimento = (a: any, b: any) => String(a.vencimento || "9999-12-31").localeCompare(String(b.vencimento || "9999-12-31"));
  const cobrancasPendentes = listaCobrancas.filter((c: any) => c.tipo !== "implementacao" && !statusPagos.includes(c.status) && !statusEncerrados.includes(c.status)).sort(ordenaVencimento);
  const implementacaoPendente = listaCobrancas.filter((c: any) => c.tipo === "implementacao" && !statusPagos.includes(c.status) && !statusEncerrados.includes(c.status)).sort(ordenaVencimento);
  const historicoPagos = listaCobrancas.filter((c: any) => statusPagos.includes(c.status)).sort((a: any, b: any) => String(b.paga_em || b.vencimento || "").localeCompare(String(a.paga_em || a.vencimento || "")));
  const totalMensalCentavos = (Number(estado.assinatura?.valor_centavos) || 0) + (Number(estado.assinatura?.banco_valor_centavos) || 0);
  const proximoVencimento = estado.assinatura?.vencimento || cobrancasPendentes.find((c: any) => c.tipo === "mensalidade" && c.vencimento)?.vencimento || "";
  const dataBr = (valor: string) => valor ? valor.slice(0, 10).split("-").reverse().join("/") : "";
  const rotuloTipoCobranca = (tipo: string) => tipo === "implementacao" ? "Implementação" : tipo === "avulsa" ? "Avulsa" : "Mensalidade";
  const rotuloStatusCobranca = (c: any) => c.status === "assinatura_ativa" ? "Assinatura ativa no cartão" : c.status === "paga" ? "Paga" : c.status === "paga_externa" ? "Paga por fora" : ["aguardando_assinatura", "aguardando_autorizacao"].includes(c.status) ? "Aguardando cadastro do cartão" : ["atrasada", "vencida", "inadimplente"].includes(c.status) ? "Atrasada" : "Aguardando pagamento";
  const linhaCobranca = (c: any) => <div key={c.referencia} className="linha-cobranca">
    <span style={{ display: "grid", gap: 2 }}>
      <strong>{rotuloTipoCobranca(c.tipo)} · {c.descricao || rotuloTipoCobranca(c.tipo)}</strong>
      <small style={{ color: "#9ca3af" }}>{c.vencimento ? `Vence em ${dataBr(c.vencimento)} · ` : ""}{rotuloStatusCobranca(c)}{c.paga_em ? ` · paga em ${dataBr(c.paga_em)}` : ""}{c.tipo !== "implementacao" && (c.multa_centavos || c.juros_centavos) ? ` · encargos do CRM: multa ${reais(c.multa_centavos || 0)}, juros ${reais(c.juros_centavos || 0)}` : ""}</small>
    </span>
    <span style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <strong style={{ color: "#a78bfa" }}>{c.valor_centavos ? reais(c.valor_centavos) : "valor no painel"}</strong>
      {c.status === "assinatura_ativa" ? null : c.pagavel && (c.link_pagamento ? <a href={c.link_pagamento} target="_blank" rel="noreferrer"><button>Pagar</button></a> : <button onClick={async () => { await agir({ acao: "pagamentos_criar_cobranca", metodo: c.tipo === "mensalidade" && (c.modo_pagamento === "recorrente" || modoPagamento === "recorrente") ? "cartao" : metodoCobranca, referencia: c.referencia }, "Cobrança pronta. Toque em Pagar."); }}>Pagar</button>)}
    </span>
  </div>;
  const [atualizacao, setAtualizacao] = useState<any>(null);
  const [atualizando, setAtualizando] = useState(false);
  const [atualizandoDesde, setAtualizandoDesde] = useState(0);
  const [confirmarOperacao, setConfirmarOperacao] = useState<any>(null);
  const [confirmarSincronia, setConfirmarSincronia] = useState<any>(null);
  async function pedirAtualizacao(confirmouOperacaoAberta: boolean, confirmouSemSincronizar = false) {
    setConfirmarOperacao(null);
    setConfirmarSincronia(null);
    setAtualizandoDesde(Date.now());
    setAtualizando(true);
    try {
      const r = await fetch("/api/atualizacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmou_operacao_aberta: confirmouOperacaoAberta, confirmou_sem_sincronizar: confirmouSemSincronizar }) });
      const d = await r.json().catch(() => ({}));
      if (r.status === 409 && d.precisa_sincronizar) {
        setAtualizando(false);
        setConfirmarSincronia(d);
        return;
      }
      if (r.status === 409 && d.precisa_confirmar) {
        setAtualizando(false);
        setConfirmarOperacao(d);
        setAtualizacao((a: any) => ({ ...(a || {}), operacao: d.operacao }));
        return;
      }
      if (!r.ok) {
        setAtualizando(false);
        setAtualizacao((a: any) => ({ ...(a || {}), disponivel: true, status: { estado: "erro", detalhe: d.erro || "Não consegui iniciar a atualização agora. Toque em Tentar de novo." } }));
      }
    } catch {
      // Servidor caindo para trocar e o esperado; a conferencia abaixo
      // recarrega sozinha quando a versao nova responder.
    }
  }
  useEffect(() => {
    if (!dono) return;
    let ativo = true;
    const conferir = async () => {
      try {
        const r = await fetch("/api/atualizacao", { cache: "no-store" });
        const d = await r.json();
        if (ativo && r.ok) setAtualizacao(d);
      } catch { }
    };
    conferir();
    const t = setInterval(conferir, 5 * 60 * 1000);
    const aoVoltar = () => { if (!document.hidden) conferir(); };
    window.addEventListener("focus", aoVoltar);
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { ativo = false; clearInterval(t); window.removeEventListener("focus", aoVoltar); document.removeEventListener("visibilitychange", aoVoltar); };
  }, [dono]);
  useEffect(() => {
    if (!atualizando) return;
    const buildAntes = String(atualizacao?.build_atual || "");
    let caiu = false;
    let encerrado = false;
    const conferir = async () => {
      try {
        const r = await fetch("/api/login", { cache: "no-store", signal: AbortSignal.timeout(2000) });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d?.build_id && buildAntes && String(d.build_id) !== buildAntes) { encerrado = true; window.location.reload(); return; }
        if (caiu && r.ok && d?.sistema === "codariafood" && String(d.build_id || "") === buildAntes) { encerrado = true; setAtualizando(false); setAtualizacao((a: any) => ({ ...(a || {}), disponivel: true, status: { estado: "erro", detalhe: "A atualização não entrou desta vez e o sistema voltou na versão anterior, sem perder dados. Mesas, pedidos e login ficaram guardados. Toque em Tentar de novo quando quiser." } })); return; }
      } catch { caiu = true; }
      try {
        const r = await fetch("/api/atualizacao?status=1", { cache: "no-store", signal: AbortSignal.timeout(2000) });
        const d = await r.json().catch(() => ({}));
        if (d?.status) setAtualizacao((a: any) => ({ ...(a || {}), status: d.status, versao_atual: d.versao_atual, operacao: d.operacao || a?.operacao }));
        // Status gravado ANTES do clique (pronta/erro da tentativa anterior)
        // nao encerra esta tentativa: era isso que fazia o banner sumir e
        // voltar em loop. So vale status novo, gravado depois do clique.
        const statusNovo = d?.status?.em && new Date(d.status.em).getTime() >= atualizandoDesde - 2000;
        if (statusNovo && d?.status?.estado === "concluida") { encerrado = true; window.location.reload(); }
        if (statusNovo && (d?.status?.estado === "erro" || d?.status?.estado === "pronta")) { encerrado = true; setAtualizando(false); }
      } catch { caiu = true; }
    };
    conferir();
    const t = setInterval(() => { if (!encerrado) conferir(); }, 1500);
    return () => clearInterval(t);
  }, [atualizando]);
  const [qrApp, setQrApp] = useState<{ apk: string; pwa: string; versaoApk: string; enderecoCaixa: string; apkDisponivel: boolean }>({ apk: "", pwa: "", versaoApk: "", enderecoCaixa: "", apkDisponivel: true });
  useEffect(() => {
    if (modal !== "config-app") return;
    let ativo = true;
    (async () => {
      let enderecoCaixa = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" ? "" : window.location.origin;
      let versaoApk = "";
      let apkDisponivel = true;
      try {
        const resposta = await fetch("/api/apk-garcom?info=1", { cache: "no-store" });
        const info = await resposta.json();
        if (info?.endereco_caixa) enderecoCaixa = info.endereco_caixa;
        versaoApk = info?.versao_apk || "";
        apkDisponivel = info?.disponivel !== false;
      } catch { }
      const modulo = await import("qrcode");
      const gerar = (texto: string) => modulo.default.toDataURL(texto, { width: 420, margin: 2 });
      const base = enderecoCaixa || window.location.origin;
      const pwa = await gerar(base + "/");
      const apk = await gerar(config.url_apk_garcom || base + "/api/apk-garcom");
      if (ativo) setQrApp({ apk, pwa, versaoApk, enderecoCaixa, apkDisponivel });
    })().catch(() => { });
    return () => { ativo = false; };
  }, [modal, config.url_apk_garcom]);
  useEffect(() => {
    if (!modal) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setModal(null); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [modal]);
  const janela = (titulo: string, conteudo: any, largura = 1180) => <div className="modal-fundo" style={{ zIndex: 80, placeItems: "center", padding: 12 }} onClick={() => setModal(null)}>
    <section className="cartao modal-painel" style={{ width: `min(96vw, ${largura}px)` }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="modal-painel-cabecalho">
        <h2 style={{ margin: 0, fontSize: 22 }}>{titulo}</h2>
        <button className="secundario" aria-label="Fechar" onClick={() => setModal(null)} style={{ minWidth: 40, minHeight: 40, fontSize: 17, padding: 6 }}>✕</button>
      </div>
      <div className="modal-painel-corpo">{conteudo}</div>
    </section>
  </div>;
  const cartaoAcao = (chave: string, titulo: string, detalhe: string, valor?: string) => <button key={chave} className="acao-cartao" onClick={() => setModal(chave)} title="Toque para abrir as opções">
    <span className="acao-dica">Toque para abrir ›</span>
    <strong>{titulo}</strong>
    <span>{detalhe}</span>
    {valor && <em>{valor}</em>}
  </button>;
  const centavos = (valor: string) => Math.round(Number(String(valor).replace(/\./g, "").replace(",", ".")) * 100);
  const mesasBalcao = estado.mesas.filter((m: any) => m.tipo === "balcao");
  const mesasEntrega = estado.mesas.filter((m: any) => m.tipo === "entrega");
  const nomeComandaPagamento = (pagamento: any) => { const mesa = estado.mesas.find((m: any) => m.numero === pagamento.mesa_numero); return mesa ? nomeMesa(mesa) : pagamento.mesa_numero >= 951 && pagamento.mesa_numero <= 960 ? `Entrega ${pagamento.mesa_numero - 950}` : pagamento.mesa_numero >= 901 && pagamento.mesa_numero <= 910 ? `Balcão ${pagamento.mesa_numero - 900}` : `Mesa ${pagamento.mesa_numero}`; };
  const rotuloEntrega = (mesa: any) => mesa.entrega_estado === "saiu" ? "Saiu para entrega" : mesa.entrega_estado === "entregue" ? "Entregue" : "Preparando";
  const balcaoAbertas = mesasBalcao.filter((m: any) => m.estado !== "livre");
  const entregasAndamento = mesasEntrega.filter((m: any) => m.estado !== "livre");
  const conteudoBalcao = <div>
    <p style={{ color: "#9ca3af", marginTop: 0 }}>Comanda sem mesa, para quem pede e retira.</p>
    <div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}>
      <label style={{ flex: "1 1 220px" }}>Nome do cliente, se quiser<input placeholder="Ex.: Maria" value={balcaoNome} onChange={(e) => setBalcaoNome(e.target.value)} /></label>
      <button onClick={async () => { const livre = mesasBalcao.find((m: any) => m.estado === "livre"); if (!livre) return; const dados = await agir({ acao: "abrir_mesa", numero: livre.numero, cliente_nome: balcaoNome }, `Comanda de balcão aberta${balcaoNome ? ` para ${balcaoNome}` : ""}`); if (dados) { setBalcaoNome(""); setModal(null); setMesaSelecionada(livre.numero); } }}>Nova comanda de balcão</button>
    </div>
    {balcaoAbertas.length > 0 ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
      {balcaoAbertas.map((mesa: any) => <button key={mesa.id} className="secundario" onClick={() => { setModal(null); setMesaSelecionada(mesa.numero); setRascunho([]); setItemMontando(null); }} style={{ minHeight: 52 }}>{nomeMesa(mesa)}<br /><small>{estadoNome(mesa.estado, mesa.tipo)} · {reais(mesa.total_centavos || 0)}{mesa.pedidos_prontos > 0 ? ` · ${mesa.pedidos_prontos} pronto(s)` : ""}</small></button>)}
    </div> : <p style={{ color: "#9ca3af" }}>Nenhuma comanda de balcão aberta.</p>}
  </div>;
  const conteudoEntregas = <div>
    <p style={{ color: "#9ca3af", marginTop: 0 }}>Comanda de delivery{Number(config.taxa_entrega_centavos || 0) > 0 ? ` · taxa ${reais(Number(config.taxa_entrega_centavos))}` : " · sem taxa configurada"}.</p>
    <div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}>
      <label style={{ flex: "1 1 160px" }}>Nome do cliente<input placeholder="Ex.: Maria" value={entregaForm.nome} onChange={(e) => setEntregaForm({ ...entregaForm, nome: e.target.value })} /></label>
      <label style={{ flex: "1 1 150px" }}>Telefone<input inputMode="tel" autoComplete="tel" placeholder="(48) 99999-9999" value={entregaForm.telefone} onChange={(e) => setEntregaForm({ ...entregaForm, telefone: mascaraTelefone(e.target.value) })} /></label>
      <label style={{ flex: "2 1 240px" }}>Endereço<input placeholder="Rua, número, bairro" value={entregaForm.endereco} onChange={(e) => setEntregaForm({ ...entregaForm, endereco: e.target.value })} /></label>
      <button onClick={async () => { const livre = mesasEntrega.find((m: any) => m.estado === "livre"); if (!livre) return; const dados = await agir({ acao: "abrir_mesa", numero: livre.numero, cliente_nome: entregaForm.nome, cliente_telefone: entregaForm.telefone, cliente_endereco: entregaForm.endereco }, `Entrega aberta para ${entregaForm.nome}`); if (dados) { setEntregaForm({ nome: "", telefone: "", endereco: "" }); setModal(null); setMesaSelecionada(livre.numero); } }}>Nova entrega</button>
    </div>
    {entregasAndamento.length > 0 ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
      {entregasAndamento.map((mesa: any) => <button key={mesa.id} className="secundario" onClick={() => { setModal(null); setMesaSelecionada(mesa.numero); setRascunho([]); setItemMontando(null); }} style={{ minHeight: 52 }}>{nomeMesa(mesa)}<br /><small>{mesa.estado === "limpeza" || mesa.estado === "checkout" ? estadoNome(mesa.estado, mesa.tipo) : rotuloEntrega(mesa)} · {reais(mesa.total_centavos || 0)}{mesa.pedidos_prontos > 0 ? ` · ${mesa.pedidos_prontos} pronto(s)` : ""}</small></button>)}
    </div> : <p style={{ color: "#9ca3af" }}>Nenhuma entrega em andamento.</p>}
  </div>;
  const conteudoOperacao = <>
  <div style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
    <button className="secundario" onClick={() => setModal("operacao-balcao")} title="Toque para abrir as comandas de balcão" style={{ minHeight: 52, fontSize: 17 }}>Balcão{balcaoAbertas.length > 0 ? ` · ${balcaoAbertas.length} aberta(s)` : ""} <span style={{ color: "#a78bfa", fontWeight: 800 }}>›</span></button>
    <button className="secundario" onClick={() => abrirCozinha && abrirCozinha()} title="Abre a cozinha em outra janela, sem pedir PIN, para o monitor secundário" style={{ minHeight: 52, fontSize: 17 }}>Abrir cozinha <span style={{ color: "#a78bfa", fontWeight: 800 }}>›</span></button>
    <button className="secundario" onClick={() => setModal("operacao-entregas")} title="Toque para abrir as entregas" style={{ minHeight: 52, fontSize: 17 }}>Entregas{entregasAndamento.length > 0 ? ` · ${entregasAndamento.length} em andamento` : ""} <span style={{ color: "#a78bfa", fontWeight: 800 }}>›</span></button>
  </div>
  {modal === "operacao-balcao" && janela("Balcão / retirada", conteudoBalcao)}
  {modal === "operacao-entregas" && janela("Entregas", conteudoEntregas)}
  <section className="cartao pdv-mesas">
    <h2 style={{ marginTop: 0 }}>{garcom ? "Mesas abertas" : "Mesas"}</h2>
    {garcom && <p style={{ color: "#9ca3af" }}>Na correria, aqui aparecem todas as mesas abertas, incluindo checkout e aguardando limpeza ou liberação, indiferente de quem abriu.</p>}
    {mesasVisiveis.length === 0 && <p>Nenhuma mesa aberta no momento.</p>}
    {estado.areas.filter((area: any) => area.ativa !== 0 && area.nome !== "Balcão / retirada" && area.nome !== "Entrega").map((area: any) => {
      const mesas = mesasVisiveis.filter((m: any) => m.area_id === area.id);
      if (!mesas.length) return null;
      return <div key={area.id} style={{ marginTop: 18 }}>
        <h3 style={{ color: "#9ca3af" }}>{area.nome}</h3>
        <div style={{ display: "grid", gridTemplateColumns: garcom ? "repeat(auto-fill,minmax(132px,1fr))" : "repeat(auto-fill,minmax(92px,1fr))", gap: garcom ? 10 : 8 }}>
          {mesas.map((mesa: any) => <button key={mesa.id} className={mesa.aguardando_pagamento_pdv ? "mesa-piscando-pdv" : mesa.estado === "livre" ? "secundario" : ""} onClick={() => { setMesaSelecionada(mesa.numero); setRascunho([]); setItemMontando(null); }} style={{ minHeight: garcom ? 104 : 68, fontSize: garcom ? 19 : 16, padding: garcom ? undefined : "8px 6px", background: mesa.estado === "limpeza" ? "#92400e" : mesa.estado === "checkout" ? "#9a3412" : undefined, color: mesa.estado === "limpeza" ? "#fde68a" : mesa.estado === "checkout" ? "#fdba74" : undefined, border: mesaSelecionada === mesa.numero ? "3px solid #a78bfa" : mesa.estado === "limpeza" ? "2px solid #f59e0b" : mesa.estado === "checkout" ? "2px solid #f97316" : undefined }}>
            Mesa {mesa.numero}<br />
            <small>{mesa.estado === "livre" ? "Livre" : mesa.estado === "aberta" ? `${mesa.aberta_por_nome || "Aberta"} · ${reais(mesa.total_centavos || 0)}` : `${estadoNome(mesa.estado, mesa.tipo)} · ${reais(mesa.total_centavos || 0)}`}</small>
            {mesa.pedidos_prontos > 0 && <><br /><small style={{ fontWeight: 800, color: "#34d399" }}>● {mesa.pedidos_prontos} pronto(s)</small></>}
            {mesa.cliente_nome && mesa.estado !== "livre" && <><br /><small style={{ fontWeight: 800 }}>{mesa.cliente_nome}{mesa.cliente_telefone ? ` · ${mesa.cliente_telefone}` : ""}</small></>}
            {mesa.aguardando_pagamento_pdv === 1 && <><br /><small style={{ fontWeight: 900 }}>💳 Fechada pelo cliente · pagar no PDV</small></>}
            {mesa.chamado_garcom_em && <><br /><small style={{ fontWeight: 900, color: "#fde68a", background: "#451a03", borderRadius: 999, padding: "2px 10px" }}>🔔 Chamou o garçom</small></>}
          </button>)}
        </div>
      </div>;
    })}
    {garcom && <details style={{ marginTop: 22 }}>
      <summary style={{ cursor: "pointer", fontSize: 21, fontWeight: 800, color: "#a78bfa" }}>Abrir mesa</summary>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(132px,1fr))", gap: 10, marginTop: 14 }}>
        {estado.mesas.filter((m: any) => m.estado === "livre" && m.tipo === "mesa" && m.area_ativa !== 0).map((mesa: any) => <button key={mesa.id} className="secundario" onClick={async () => { const dados = await agir({ acao: "abrir_mesa", numero: mesa.numero }, `Mesa ${mesa.numero} aberta`); if (dados) setMesaSelecionada(mesa.numero); }} style={{ minHeight: 104, fontSize: 19 }}>Mesa {mesa.numero}<br /><small>{mesa.area}</small></button>)}
      </div>
    </details>}
  </section>

  {mesaAtual && !garcom && <div className="modal-fundo" style={{ zIndex: 70, placeItems: "center", padding: 12 }} onClick={() => setMesaSelecionada(null)}>
    <section className="cartao modal-dono" style={{ width: "min(96vw, 760px)" }} onClick={(e) => e.stopPropagation()}>
      <div className="modal-dono-cabecalho" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <h2 style={{ margin: 0, fontSize: 24 }}>{nomeMesa(mesaAtual)}{mesaAtual.tipo === "mesa" ? ` · ${mesaAtual.area}` : ""}</h2>
        <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <span className="selo" style={{ color: estadosMesa[mesaAtual.estado].cor, background: estadosMesa[mesaAtual.estado].fundo, fontSize: 13, padding: "6px 12px" }}>{mesaAtual.estado === "livre" ? "Livre" : mesaAtual.estado === "aberta" ? `Aberta por ${mesaAtual.aberta_por_nome || ""} às ${hora(mesaAtual.aberta_em)}` : estadoNome(mesaAtual.estado, mesaAtual.tipo)}</span>
          <button className="secundario" aria-label="Fechar" onClick={() => setMesaSelecionada(null)} style={{ minWidth: 40, minHeight: 40, fontSize: 17, padding: 6 }}>✕</button>
        </span>
      </div>
      {mesaAtual.estado === "livre" ? <div className="modal-dono-corpo" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
        <div className="modal-dono-coluna">
          <button style={{ fontSize: 17, padding: "13px 24px" }} onClick={() => agir({ acao: "abrir_mesa", numero: mesaAtual.numero }, `${nomeMesa(mesaAtual)} aberta`)}>{abrirBotao(mesaAtual)}</button>
        </div>
      </div> : <>
        <div className="modal-dono-corpo" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
          <div className="modal-dono-coluna">
            <p style={{ fontSize: 19, margin: "0 0 10px" }}>{mesaAtual.estado === "aberta" ? (mesaAtual.tipo === "entrega" ? "Total da entrega" : mesaAtual.tipo === "balcao" ? "Total do balcão" : "Total da mesa") : "Total do checkout"}: <strong style={{ color: "#a78bfa" }}>{reais(totalMesa)}</strong>{mesaAtual.taxa_entrega_centavos > 0 ? <small style={{ color: "#93c5fd" }}> (inclui taxa de entrega de {reais(mesaAtual.taxa_entrega_centavos)})</small> : null}</p>
            {mesaAtual.tipo === "entrega" && <div style={{ background: "#1e293b", borderRadius: 12, padding: "10px 12px", marginBottom: 10, fontSize: 14, lineHeight: 1.6 }}>
              <strong>{mesaAtual.cliente_nome}</strong> · {formatarTelefone(mesaAtual.cliente_telefone)}<br />{mesaAtual.cliente_endereco}<br />
              <span className="selo" style={{ color: mesaAtual.entrega_estado === "entregue" ? "#34d399" : mesaAtual.entrega_estado === "saiu" ? "#93c5fd" : "#fde68a", background: "#1e293b", marginTop: 4 }}>{rotuloEntrega(mesaAtual)}</span>
              <span style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                {mesaAtual.entrega_estado !== "saiu" && mesaAtual.entrega_estado !== "entregue" && <button className="secundario" style={{ fontSize: 14, padding: "9px 14px" }} onClick={() => agir({ acao: "entrega_estado", numero: mesaAtual.numero, entrega_estado: "saiu" }, "Entrega saiu para o cliente")}>Saiu para entrega</button>}
                {mesaAtual.entrega_estado === "saiu" && <button className="sucesso" style={{ fontSize: 14, padding: "9px 14px" }} onClick={() => agir({ acao: "entrega_estado", numero: mesaAtual.numero, entrega_estado: "entregue" }, "Entrega entregue ao cliente")}>Entregue</button>}
                {mesaAtual.entrega_estado === "entregue" && <button className="secundario" style={{ fontSize: 14, padding: "9px 14px" }} onClick={() => agir({ acao: "entrega_estado", numero: mesaAtual.numero, entrega_estado: "preparando" }, "Entrega voltou para preparando")}>Voltar para preparando</button>}
              </span>
            </div>}
            {mesaAtual.tipo === "mesa" && mesaAtual.couvert_valor_centavos > 0 && mesaAtual.estado === "aberta" && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10, background: "#1e293b", borderRadius: 12, padding: "10px 12px" }}>
              <strong>Couvert artístico: {reais(mesaAtual.couvert_valor_centavos)} por pessoa · {mesaAtual.couvert_pessoas} pessoa(s) = {reais(mesaAtual.couvert_pessoas * mesaAtual.couvert_valor_centavos)}</strong>
              <button className="secundario" style={{ padding: "7px 12px" }} onClick={() => agir({ acao: "ajustar_couvert", numero: mesaAtual.numero, pessoas: Math.max(0, mesaAtual.couvert_pessoas - 1) }, "Couvert ajustado")}>− pessoa</button>
              <button className="secundario" style={{ padding: "7px 12px" }} onClick={() => agir({ acao: "ajustar_couvert", numero: mesaAtual.numero, pessoas: Math.min(99, mesaAtual.couvert_pessoas + 1) }, "Couvert ajustado")}>+ pessoa</button>
              {mesaAtual.couvert_pessoas > 0 && <button className="perigo" style={{ padding: "7px 12px" }} onClick={() => agir({ acao: "ajustar_couvert", numero: mesaAtual.numero, pessoas: 0 }, "Couvert removido desta comanda")}>Remover couvert</button>}
            </div>}
            <span style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              {mesaAtual.estado === "aberta" && <button style={{ fontSize: 15, padding: "10px 18px" }} onClick={abrirNovoPedidoPdv}>Novo pedido</button>}
              <button className="secundario" style={{ fontSize: 14, padding: "9px 14px" }} onClick={() => mostrarComanda(mesaAtual.numero)}>QR da comanda do cliente</button>
              <button className="secundario" style={{ fontSize: 14, padding: "9px 14px" }} onClick={imprimirComandaMesa}>Imprimir comanda</button>
            </span>
            {mesaAtual.checkout_em && <p style={{ color: "#fdba74", fontWeight: 700, margin: "0 0 10px", fontSize: 14 }}>Checkout por {mesaAtual.checkout_por_nome} às {hora(mesaAtual.checkout_em)}{mesaAtual.checkout_confirmado_em ? ` · confirmado por ${mesaAtual.checkout_confirmado_por_nome} às ${hora(mesaAtual.checkout_confirmado_em)}` : " · aguardando confirmação do caixa"}</p>}
            {mesaAtual.estado === "limpeza" && <p style={{ color: "#fde68a", fontWeight: 800, fontSize: 16, margin: "0 0 10px" }}>{mesaAtual.tipo === "mesa" ? "Aguardando limpeza. Só libera depois de limpar." : "Aguardando liberação da comanda."}</p>}
            {pedidosDaMesa.length === 0 && <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum pedido lançado {mesaAtual.tipo === "entrega" ? "nesta entrega" : mesaAtual.tipo === "balcao" ? "neste balcão" : "nesta mesa"} ainda.</p>}
            <div style={{ display: "grid", gap: 8 }}>{pedidosDaMesa.map((p: any) => cartaoPedido(p, false, true))}</div>
          </div>
        </div>
        <div className="modal-dono-rodape">
          {mesaAtual.estado === "aberta" && pedidosDaMesa.length === 0 && totalMesa === 0 ? <button className="sucesso" style={{ fontSize: 16, padding: "12px 28px", minWidth: 220 }} onClick={async () => { const dados = await agir({ acao: "checkout_mesa", numero: mesaAtual.numero, formas: [] }, `${nomeMesa(mesaAtual)} fechada sem itens; voltou a ficar livre`); if (dados) setMesaSelecionada(null); }}>Fechar mesa sem itens</button> : mesaAtual.estado === "aberta" && <button style={{ fontSize: 16, padding: "12px 28px", minWidth: 220 }} onClick={() => abrirCheckoutPdv(mesaAtual.numero)}>Checkout</button>}
          {mesaAtual.estado === "checkout" && <button className="sucesso" style={{ fontSize: 16, padding: "12px 28px", minWidth: 220 }} onClick={() => abrirCheckoutPdv(mesaAtual.numero)}>Confirmar checkout no PDV</button>}
          {mesaAtual.estado === "limpeza" && <button className="sucesso" style={{ fontSize: 16, padding: "12px 28px", minWidth: 220 }} onClick={async () => { const dados = await agir({ acao: "liberar_mesa", numero: mesaAtual.numero }, liberadaMensagem(mesaAtual)); if (dados) setMesaSelecionada(null); }}>{liberarBotao(mesaAtual.tipo)}</button>}
        </div>
      </>}
    </section>
  </div>}
  {modalNovoPedidoPdv()}
  </>;
  const listaCardapio = <section className="cartao pdv-rolagem" style={{ padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0 }}>Cardápio</h2>
          {dono && <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="secundario" style={{ padding: "9px 14px" }} onClick={() => setModal("categoria")}>Nova categoria</button>
            <button style={{ padding: "9px 14px" }} onClick={() => { setItem({ id: 0, categoria_id: estado.categorias[0]?.id || "", nome: "", preco: "", opcionais: "", retiradas: "", estoque_quantidade: "", estoque_minimo: "", vai_cozinha: "sim" }); setModal("item"); }}>Novo item</button>
          </span>}
        </div>
        {estado.categorias.map((cat: any) => <div key={cat.id} style={{ marginTop: 14 }}>
          <h3 style={{ color: "#94a3b8", margin: "0 0 6px", fontSize: 14, textTransform: "uppercase", letterSpacing: .6 }}>{cat.nome}</h3>
          <div style={{ display: "grid", gap: 6 }}>
            {estado.itens.filter((i: any) => i.categoria_id === cat.id).map((i: any) => { const estoque = rotuloEstoque(i); return <article key={i.id} className="linha-registro">
              <span className="linha-principal"><strong>{i.nome}</strong><small>{[i.opcionais ? `Adicionais: ${i.opcionais}` : "", i.retiradas ? `Pode tirar: ${i.retiradas}` : ""].filter(Boolean).join(" · ") || cat.nome}</small></span>
              {estoque ? <span style={{ color: estoque.cor, fontWeight: 800, fontSize: 13, whiteSpace: "nowrap" }}>{estoque.texto}</span> : <span />}
              <strong style={{ color: "#a78bfa", whiteSpace: "nowrap" }}>{reais(i.preco_centavos)}</strong>
              {dono && <span style={{ display: "flex", gap: 6 }}>
                <button className="secundario linha-botao" onClick={() => { setItem({ id: i.id, categoria_id: i.categoria_id, nome: i.nome, preco: (i.preco_centavos / 100).toFixed(2).replace(".", ","), opcionais: i.opcionais, retiradas: i.retiradas, estoque_quantidade: i.estoque_quantidade ?? "", estoque_minimo: i.estoque_minimo || "", vai_cozinha: i.vai_cozinha === 0 ? "nao" : "sim" }); setModal("item"); }}>Editar</button>
                <button className="perigo linha-botao" onClick={() => agir({ acao: "excluir_item", id: i.id }, "Item retirado do cardápio")}>Excluir</button>
              </span>}
            </article>; })}
          </div>
        </div>)}
      </section>;


  const caixa = estado.caixa;
  const turno = caixa?.turno;
  const secaoCaixa = <section className="cartao" style={{ marginTop: 14 }}>
    <h3 style={{ marginTop: 0 }}>Caixa do turno</h3>
    {!turno ? <>
      <p style={{ color: "#9ca3af" }}>Nenhum turno aberto. Abra o turno com o fundo de caixa para as vendas em dinheiro entrarem na conferência.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
        <label>Fundo de caixa em reais<input inputMode="decimal" placeholder="100,00" value={caixaForm.fundo} onChange={(e) => setCaixaForm({ ...caixaForm, fundo: e.target.value })} style={{ maxWidth: 220 }} /></label>
        <label>Hoje tem couvert artístico? Valor por pessoa, vazio se não<input inputMode="decimal" placeholder="Ex.: 15,00" value={caixaForm.couvert} onChange={(e) => setCaixaForm({ ...caixaForm, couvert: e.target.value })} style={{ maxWidth: 260 }} /></label>
        <button onClick={() => agir({ acao: "abrir_turno", fundo_centavos: centavos(caixaForm.fundo || "0"), couvert_centavos: centavos(caixaForm.couvert || "0") }, "Turno de caixa aberto")}>Abrir turno</button>
      </div>
    </> : <>
      <p style={{ color: "#9ca3af", marginTop: 0 }}>Aberto por {turno.aberto_por_nome} às {hora(turno.aberto_em)} · fundo de {reais(turno.fundo_centavos)}{turno.couvert_centavos > 0 ? ` · couvert artístico de ${reais(turno.couvert_centavos)} por pessoa` : ""}</p>
      <div className="painel-grade">
        <article className="painel-linha-cartao"><strong>Dinheiro vendido</strong><span style={{ color: "#a78bfa", fontWeight: 800 }}>{reais(turno.por_forma.dinheiro.total_centavos)}</span><small style={{ color: "#9ca3af" }}>{turno.por_forma.dinheiro.quantidade} pagamento(s)</small></article>
        <article className="painel-linha-cartao"><strong>Cartão e Pix</strong><span style={{ color: "#a78bfa", fontWeight: 800 }}>{reais((turno.por_forma.cartao?.total_centavos || 0) + (turno.por_forma.cartao_credito?.total_centavos || 0) + (turno.por_forma.cartao_debito?.total_centavos || 0) + turno.por_forma.pix.total_centavos)}</span><small style={{ color: "#9ca3af" }}>não entra na gaveta</small></article>
        <article className="painel-linha-cartao"><strong>Sangrias / suprimentos</strong><span style={{ color: "#a78bfa", fontWeight: 800 }}>{reais(turno.sangrias_centavos)} / {reais(turno.suprimentos_centavos)}</span><small style={{ color: "#9ca3af" }}>retiradas e reforços</small></article>
        <article className="painel-linha-cartao"><strong>Dinheiro esperado na gaveta</strong><span style={{ color: "#34d399", fontWeight: 800 }}>{reais(turno.dinheiro_esperado_centavos)}</span><small style={{ color: "#9ca3af" }}>fundo + dinheiro + suprimentos − sangrias</small></article>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10, alignItems: "end", marginTop: 14 }}>
        <label>O que registrar?<select value={caixaForm.tipo} onChange={(e) => setCaixaForm({ ...caixaForm, tipo: e.target.value })}><option value="sangria">Sangria, tirar dinheiro</option><option value="suprimento">Suprimento, reforçar o caixa</option></select></label>
        <label>Valor em reais<input inputMode="decimal" placeholder="50,00" value={caixaForm.valor} onChange={(e) => setCaixaForm({ ...caixaForm, valor: e.target.value })} /></label>
        <label>Motivo<input placeholder="Ex.: depósito no banco" value={caixaForm.motivo} onChange={(e) => setCaixaForm({ ...caixaForm, motivo: e.target.value })} /></label>
        <button className="secundario" onClick={async () => { const dados = await agir({ acao: "movimentar_caixa", tipo: caixaForm.tipo, valor_centavos: centavos(caixaForm.valor), motivo: caixaForm.motivo }, caixaForm.tipo === "sangria" ? "Sangria registrada" : "Suprimento registrado"); if (dados) setCaixaForm({ ...caixaForm, valor: "", motivo: "" }); }}>Registrar</button>
      </div>
      {turno.movimentacoes.length > 0 && <div className="painel-lista" style={{ marginTop: 12 }}>
        {turno.movimentacoes.map((movimento: any) => <div key={movimento.id} className="painel-linha"><span><strong>{movimento.tipo === "sangria" ? "Sangria" : "Suprimento"}</strong> · {hora(movimento.criado_em)} · {movimento.usuario_nome}</span><span style={{ color: "#9ca3af" }}>{movimento.motivo}</span><strong style={{ color: movimento.tipo === "sangria" ? "#fca5a5" : "#34d399" }}>{movimento.tipo === "sangria" ? "−" : "+"} {reais(movimento.valor_centavos)}</strong></div>)}
      </div>}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end", marginTop: 16, borderTop: "1px solid rgba(255,255,255,.12)", paddingTop: 14 }}>
        <label>Dinheiro contado na gaveta, em reais<input inputMode="decimal" placeholder="0,00" value={caixaForm.informado} onChange={(e) => setCaixaForm({ ...caixaForm, informado: e.target.value })} style={{ maxWidth: 260 }} /></label>
        <button className="sucesso" onClick={async () => { const dados = await agir({ acao: "fechar_turno", dinheiro_informado_centavos: centavos(caixaForm.informado || "0") }, "Turno fechado"); if (dados) setCaixaForm({ ...caixaForm, informado: "" }); }}>Fechar turno e conferir</button>
        {caixaForm.informado && <span style={{ fontWeight: 800, color: centavos(caixaForm.informado) - turno.dinheiro_esperado_centavos === 0 ? "#34d399" : "#fca5a5" }}>Diferença: {reais(centavos(caixaForm.informado) - turno.dinheiro_esperado_centavos)}</span>}
      </div>
    </>}
    {dono && caixa?.historico?.length > 0 && <>
      <h4 style={{ marginBottom: 8 }}>Turnos fechados</h4>
      <div className="painel-lista">
        {caixa.historico.map((fechado: any) => <div key={fechado.id} className="painel-linha"><span><strong>{new Date(fechado.aberto_em).toLocaleDateString("pt-BR")}</strong> {hora(fechado.aberto_em)}–{hora(fechado.fechado_em)} · {fechado.aberto_por_nome} → {fechado.fechado_por_nome}</span><span style={{ color: "#9ca3af" }}>esperado {reais(fechado.dinheiro_esperado_centavos)} · contado {reais(fechado.dinheiro_informado_centavos)}</span><strong style={{ color: fechado.diferenca_centavos === 0 ? "#34d399" : "#fca5a5" }}>diferença {reais(fechado.diferenca_centavos)}</strong></div>)}
      </div>
    </>}
  </section>;

  const financeiro = estado.financeiro;
  const relatorios = estado.relatorios;
  const resumo = financeiro?.periodos?.[periodo];
  const formas: Record<string, string> = { dinheiro: "Dinheiro", cartao: "Cartão", cartao_credito: "Cartão de crédito", cartao_debito: "Cartão de débito", pix: "Pix" };
  const cartaoResumo = (titulo: string, valor: string, detalhe?: string) => <article className="cartao painel-cartao">
    <div style={{ color: "#9ca3af", fontSize: 13, fontWeight: 700 }}>{titulo}</div>
    <div style={{ fontSize: 28, fontWeight: 800, color: "#a78bfa", marginTop: 4 }}>{valor}</div>
    {detalhe && <div style={{ color: "#9ca3af", fontSize: 13, marginTop: 2 }}>{detalhe}</div>}
  </article>;
  const blocoFormas = <section className="cartao" style={{ marginTop: 0 }}>
        <h3 style={{ marginTop: 0 }}>Por forma de pagamento</h3>
        <div className="painel-grade">
          {Object.entries(formas).map(([valor, nome]) => {
            const forma = resumo.por_forma[valor] || { total_centavos: 0, quantidade: 0 };
            return <article key={valor} className="painel-linha-cartao">
              <strong>{nome}</strong>
              <span style={{ color: "#a78bfa", fontWeight: 800 }}>{reais(forma.total_centavos)}</span>
              <small style={{ color: "#9ca3af" }}>{forma.quantidade} pagamento(s)</small>
            </article>;
          })}
        </div>
        {resumo.couvert_centavos > 0 && <p style={{ color: "#f9a8d4", fontWeight: 800, margin: "10px 0 0" }}>Couvert artístico no período: {reais(resumo.couvert_centavos)} (separado do consumo)</p>}
      </section>;
  const blocoRepasse = <><section className="cartao" style={{ marginTop: 0 }}>
        <h3 style={{ marginTop: 0 }}>Repasse dos garçons</h3>
        {financeiro.repasse?.[periodo] ? <>
          <p style={{ color: "#9ca3af", marginTop: 0 }}>{financeiro.repasse[periodo].percentual}% sobre {reais(financeiro.repasse[periodo].base_centavos)} ({financeiro.repasse[periodo].base === "pedido" ? "pedidos entregues" : financeiro.repasse[periodo].base === "mesa" ? "total das mesas fechadas" : "total do período"}) = <strong style={{ color: "#a78bfa" }}>{reais(financeiro.repasse[periodo].total_centavos)}</strong> para dividir {financeiro.repasse[periodo].modo === "compartilhado" ? "entre os garçons que trabalharam no período" : financeiro.repasse[periodo].modo === "quem_abriu" ? "para quem abriu a mesa" : "para quem entregou"}.</p>
          {financeiro.repasse[periodo].mesas_fora_da_regra > 0 && <p style={{ color: "#fde68a", fontWeight: 700 }}>{financeiro.repasse[periodo].mesas_fora_da_regra} mesa(s) ficaram fora do repasse pela espera ou pelo máximo de mesas abertas por garçom.</p>}
          <div className="painel-lista">
            {financeiro.repasse[periodo].por_garcom.map((linha: any) => <div key={linha.id} className="painel-linha"><strong>{linha.nome}</strong><span style={{ display: "flex", gap: 10, alignItems: "center" }}><strong style={{ color: "#a78bfa" }}>{reais(linha.valor_centavos)}</strong>{linha.pago ? <span style={{ color: "#34d399", fontWeight: 800 }}>pago{linha.pago_em ? ` em ${new Date(linha.pago_em).toLocaleDateString("pt-BR")}` : ""}</span> : linha.valor_centavos > 0 ? <button className="secundario" style={{ padding: "7px 12px", fontSize: 14 }} onClick={() => agir({ acao: "marcar_repasse_pago", garcom_id: linha.id, periodo: financeiro.repasse[periodo].periodo, inicio: financeiro.repasse[periodo].inicio, fim: financeiro.repasse[periodo].fim, valor_centavos: linha.valor_centavos }, `Repasse de ${linha.nome} marcado como pago`)}>Marcar como pago</button> : null}</span></div>)}
          </div>
        </> : <p style={{ color: "#9ca3af", margin: 0 }}>Sem repasse calculado ainda.</p>}
      </section>
      {financeiro.repasses_pagos?.length > 0 && <section className="cartao" style={{ marginTop: 14 }}>
        <h3 style={{ marginTop: 0 }}>Repasses já pagos</h3>
        <div className="painel-lista">
          {financeiro.repasses_pagos.map((repassePago: any) => <div key={repassePago.id} className="painel-linha"><span><strong>{repassePago.garcom_nome}</strong> · {repassePago.periodo === "hoje" ? "dia" : `${repassePago.periodo} dias`} a partir de {new Date(`${repassePago.inicio}T12:00:00`).toLocaleDateString("pt-BR")}</span><span style={{ color: "#9ca3af" }}>pago em {new Date(repassePago.pago_em).toLocaleDateString("pt-BR")}{repassePago.pago_por_nome ? ` por ${repassePago.pago_por_nome}` : ""}</span><strong style={{ color: "#34d399" }}>{reais(repassePago.valor_centavos)}</strong></div>)}
        </div>
      </section>}</>;
  const blocoDespesas = <section className="cartao" style={{ marginTop: 0 }}>
        <h3 style={{ marginTop: 0 }}>Despesas e contas a pagar</h3>
        <p style={{ color: "#9ca3af", marginTop: 0 }}>Despesa não sai da gaveta do caixa: ela entra no resultado do período quando você marca como paga.</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10, alignItems: "end" }}>
          <label>Descrição<input placeholder="Ex.: aluguel, fornecedor" value={despesaForm.descricao} onChange={(e) => setDespesaForm({ ...despesaForm, descricao: e.target.value })} /></label>
          <label>Valor em reais<input inputMode="decimal" placeholder="500,00" value={despesaForm.valor} onChange={(e) => setDespesaForm({ ...despesaForm, valor: e.target.value })} /></label>
          <label>Vencimento<input type="date" value={despesaForm.vencimento} onChange={(e) => setDespesaForm({ ...despesaForm, vencimento: e.target.value })} /></label>
          <button onClick={async () => { const dados = await agir({ acao: "salvar_despesa", descricao: despesaForm.descricao, valor_centavos: centavos(despesaForm.valor), vencimento: despesaForm.vencimento }, "Despesa registrada"); if (dados) setDespesaForm({ descricao: "", valor: "", vencimento: new Date().toISOString().slice(0, 10) }); }}>Registrar despesa</button>
        </div>
        {financeiro.despesas?.length > 0 && <div className="painel-lista" style={{ marginTop: 12 }}>
          {financeiro.despesas.map((despesa: any) => <div key={despesa.id} className="painel-linha"><span><strong>{despesa.descricao}</strong> · vence {new Date(`${despesa.vencimento}T12:00:00`).toLocaleDateString("pt-BR")}</span><span style={{ display: "flex", gap: 8, alignItems: "center" }}><strong style={{ color: despesa.paga ? "#34d399" : "#fde68a" }}>{reais(despesa.valor_centavos)} {despesa.paga ? "· paga" : "· a pagar"}</strong>{!despesa.paga && <button className="secundario" style={{ padding: "7px 12px", fontSize: 14 }} onClick={() => agir({ acao: "pagar_despesa", id: despesa.id }, "Despesa marcada como paga")}>Marcar paga</button>}<button className="perigo" style={{ padding: "7px 12px", fontSize: 14 }} onClick={() => agir({ acao: "excluir_despesa", id: despesa.id }, "Despesa excluída")}>Excluir</button></span></div>)}
        </div>}
      </section>;
  const blocoRecentes = <section className="cartao" style={{ marginTop: 0 }}>
        <h3 style={{ marginTop: 0 }}>Pagamentos recentes</h3>
        {financeiro.recentes.length === 0 && <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum pagamento registrado ainda.</p>}
        <div className="painel-lista">
          {financeiro.recentes.map((pagamento: any) => <div key={pagamento.id} className="painel-linha">
            <span><strong>{nomeComandaPagamento(pagamento)}</strong> · {new Date(pagamento.criado_em).toLocaleDateString("pt-BR")} às {hora(pagamento.criado_em)}</span>
            <span>{pagamento.formas?.length ? pagamento.formas.map((f: any) => `${formas[f.forma] || f.forma} ${reais(f.valor_centavos)}`).join(" + ") : formas[pagamento.forma] || pagamento.forma}</span>
            <span style={{ color: "#9ca3af" }}>{pagamento.usuario_nome || ""}{pagamento.troco_centavos ? ` · troco ${reais(pagamento.troco_centavos)}` : ""}{pagamento.desconto_centavos ? ` · desconto ${reais(pagamento.desconto_centavos)}` : ""}</span>
            <strong style={{ color: "#a78bfa" }}>{reais(pagamento.total_centavos)}</strong>
          </div>)}
        </div>
      </section>;
  const blocoExportar = <div style={{ display: "grid", gap: 12 }}>
    <p style={{ color: "#9ca3af", margin: 0 }}>A planilha traz pagamentos e despesas do período escolhido no Financeiro. O backup é uma cópia completa dos dados: guarde em lugar seguro, ele tem tudo do restaurante.</p>
    <span style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
      <a href={`/api/exportar?tipo=csv&periodo=${periodo}`}><button>Exportar planilha CSV</button></a>
      <a href="/api/exportar?tipo=backup"><button className="secundario">Baixar backup completo</button></a>
    </span>
  </div>;
  const secaoFinanceiro = <div className="painel-secao">
    <div style={{ display: "flex", justifyContent: "flex-end", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <nav style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {[["hoje", "Hoje"], ["7", "7 dias"], ["30", "30 dias"]].map(([valor, nome]) => <button key={valor} className={periodo === valor ? "" : "secundario"} onClick={() => setPeriodo(valor)}>{nome}</button>)}
      </nav>
    </div>
    {!resumo ? <p style={{ color: "#64748b" }}>Sem dados financeiros ainda. Finalize um checkout no PDV para ver os números aqui.</p> : <>
      <div className="painel-grade">
        {cartaoResumo("Total vendido", reais(resumo.total_centavos), `${resumo.checkouts} checkout(s) · ticket médio ${reais(resumo.ticket_medio_centavos)}`)}
        {cartaoResumo("Resultado do período", reais(resumo.resultado_centavos ?? resumo.total_centavos), "vendido menos despesas pagas")}
        {cartaoResumo("Despesas pagas", reais(resumo.despesas_pagas_centavos || 0), resumo.despesas_abertas_centavos ? `${reais(resumo.despesas_abertas_centavos)} ainda a pagar` : "nada a pagar no período")}
        {cartaoResumo("Descontos e acréscimos", `${reais(resumo.desconto_centavos)} / ${reais(resumo.acrescimo_centavos)}`, "descontos dados / acréscimos")}
      </div>
      <div className="acao-grade">
        {cartaoAcao("caixa", "Caixa do turno", turno ? `Aberto por ${turno.aberto_por_nome} · esperado na gaveta` : "Nenhum turno aberto", turno ? reais(turno.dinheiro_esperado_centavos) : "Abrir turno")}
        {cartaoAcao("recentes", "Pagamentos", "Por forma e pagamentos recentes", reais(resumo.total_centavos))}
        {cartaoAcao("repasse", "Repasse dos garçons", "Valor por garçom e marcar como pago", financeiro.repasse?.[periodo] ? reais(financeiro.repasse[periodo].total_centavos) : undefined)}
        {cartaoAcao("despesas", "Despesas", "Contas a pagar e despesas do período", resumo.despesas_abertas_centavos ? `${reais(resumo.despesas_abertas_centavos)} a pagar` : "Em dia")}
        {cartaoAcao("exportar", "Exportar e backup", "Planilha CSV do período e cópia completa dos dados")}
      </div>
    </>}
  </div>;
  const tempo = (valor: any) => valor?.media_minutos === null || valor?.media_minutos === undefined ? "—" : `${String(valor.media_minutos).replace(".", ",")} min`;
  const secaoRelatorios = <div className="pdv-rolagem painel-secao">
    <p style={{ margin: 0, color: "#64748b", fontWeight: 700 }}>Últimos 30 dias</p>
    {!relatorios ? <p style={{ color: "#9ca3af" }}>Sem dados ainda.</p> : <>
      <div className="painel-grade">
        {cartaoResumo("Pedidos lançados", String(relatorios.pedidos_30d))}
        {cartaoResumo("Espera até o preparo", tempo(relatorios.tempos.espera_preparo), `${relatorios.tempos.espera_preparo.quantidade} pedido(s)`)}
        {cartaoResumo("Tempo de preparo", tempo(relatorios.tempos.preparo), `${relatorios.tempos.preparo.quantidade} pedido(s)`)}
        {cartaoResumo("Pronto até entregar", tempo(relatorios.tempos.entrega), `${relatorios.tempos.entrega.quantidade} pedido(s)`)}
        {cartaoResumo("Pedido até a mesa", tempo(relatorios.tempos.total), "tempo total médio")}
      </div>
      <div className="painel-duas-colunas">
        <section className="cartao">
          <h3 style={{ marginTop: 0 }}>Por pessoa</h3>
          {relatorios.por_garcom.length === 0 && <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum pedido no período.</p>}
          <div className="painel-lista">
            {relatorios.por_garcom.map((linha: any) => <div key={linha.nome} className="painel-linha">
              <strong>{linha.nome}</strong>
              <span>{linha.pedidos} pedido(s) lançado(s)</span>
              <span>{linha.entregas} entrega(s)</span>
              <strong style={{ color: "#a78bfa" }}>{reais(linha.total_centavos)}</strong>
            </div>)}
          </div>
        </section>
        <section className="cartao">
          <h3 style={{ marginTop: 0 }}>Itens mais vendidos</h3>
          {relatorios.itens_mais_vendidos.length === 0 && <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum item vendido no período.</p>}
          <div className="painel-lista">
            {relatorios.itens_mais_vendidos.map((linha: any) => <div key={linha.nome} className="painel-linha">
              <strong>{linha.quantidade}× {linha.nome}</strong>
              <strong style={{ color: "#a78bfa" }}>{reais(linha.total_centavos)}</strong>
            </div>)}
          </div>
        </section>
      </div>
    </>}
  </div>;

  if (!dono) return (
    <div className="pdv-corpo">
      {aba === "operacao" && conteudoOperacao}
      {aba === "caixa" && <div className="pdv-rolagem painel-secao">{secaoCaixa}</div>}
      {aba === "cardapio" && listaCardapio}
    </div>
  );
  return (
    <div className="dono-conteudo">
        {!atualizando && confirmarOperacao && <section className="cartao" style={{ padding: 16, marginBottom: 12, border: "2px solid #d97706", background: "#451a03", color: "#fef3c7" }}>
          <strong style={{ fontSize: 18 }}>Atualizar mesmo com a operação aberta?</strong>
          <p style={{ color: "#fde68a", margin: "6px 0", lineHeight: 1.6 }}>{confirmarOperacao.detalhe}</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button onClick={() => pedirAtualizacao(true)}>Sim, atualizar agora mesmo assim</button>
            <button className="secundario" onClick={() => setConfirmarOperacao(null)}>Agora não</button>
          </div>
        </section>}
        {!atualizando && confirmarSincronia && <section className="cartao" style={{ padding: 16, marginBottom: 12, border: "2px solid #d97706", background: "#451a03", color: "#fef3c7" }}>
          <strong style={{ fontSize: 18 }}>Sincronizar antes de atualizar?</strong>
          <p style={{ color: "#fde68a", margin: "6px 0", lineHeight: 1.6 }}>{confirmarSincronia.detalhe}</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button onClick={() => pedirAtualizacao(true)}>Sincronizar e atualizar</button>
            <button className="secundario" onClick={() => pedirAtualizacao(true, true)}>Atualizar mesmo assim</button>
            <button className="secundario" onClick={() => setConfirmarSincronia(null)}>Agora não</button>
          </div>
        </section>}
        {!atualizando && !confirmarOperacao && !confirmarSincronia && atualizacao?.disponivel && atualizacao?.status?.estado !== "erro" && <section className="cartao" style={{ padding: 16, marginBottom: 12, border: "2px solid #a78bfa" }}>
          <strong style={{ fontSize: 18 }}>Atualização a caminho: versão {atualizacao.versao_nova}</strong>
          <p style={{ color: "#cbd5e1", margin: "6px 0", lineHeight: 1.6 }}>{(atualizacao.status?.estado === "pronta" || atualizacao.status?.estado === "agendada") ? atualizacao.status.detalhe : `Ela está agendada para a próxima abertura: nada baixa agora, com o sistema aberto. Ao encerrar e reabrir pelo atalho, ela baixa e aplica antes de abrir o sistema. Se preferir antecipar, toque no botão${atualizacao.operacao?.aberta ? ": como há mesa/pedido aberto, o sistema pede uma confirmação e guarda tudo antes de trocar" : ""}.`}</p>
          <button onClick={() => pedirAtualizacao(false)}>Atualizar agora</button>
        </section>}
        {atualizando && <section className="cartao" style={{ padding: 16, marginBottom: 12, border: "2px solid #d97706", background: "#451a03", color: "#fef3c7" }}>
          <strong style={{ fontSize: 18 }}>Atualizando o CodariaFood...</strong>
          <p style={{ color: "#cbd5e1", margin: "6px 0" }}>{atualizacao?.status?.detalhe || "Verificando a sincronização, sincronizando pendências e preparando a versão nova. Não desligue o computador."} A tela recarrega sozinha quando terminar, sem pedir login de novo.</p>
        </section>}
        {!atualizando && !confirmarOperacao && !confirmarSincronia && atualizacao?.status?.estado === "erro" && <section className="cartao" style={{ padding: 16, marginBottom: 12, border: "2px solid #dc2626", background: "#450a0a", color: "#fee2e2" }}>
          <strong style={{ fontSize: 18 }}>Atualização adiada</strong>
          <p style={{ color: "#cbd5e1", margin: "6px 0", lineHeight: 1.6 }}>{atualizacao.status.detalhe}</p>
          {atualizacao.status.detalhe_tecnico && <p style={{ color: "#9ca3af", margin: "6px 0", fontSize: 13 }}>Motivo registrado: {atualizacao.status.detalhe_tecnico} Detalhes em data/codariafood.log neste caixa.</p>}
          {atualizacao.disponivel && <button onClick={() => pedirAtualizacao(false)}>Tentar de novo</button>}
        </section>}
        {!atualizando && atualizacao?.status?.estado === "concluida" && <p style={{ color: "#6ee7b7", margin: "0 0 10px" }}>Sistema atualizado para a versão {atualizacao.status.versao_atual}. Tudo certo, pode operar normalmente.</p>}
        {!atualizacao?.disponivel && atualizacao?.aviso && <p style={{ color: "#9ca3af", margin: "0 0 10px" }}>{atualizacao.aviso}</p>}
        {aba === "operacao" && conteudoOperacao}
        {aba === "financeiro" && secaoFinanceiro}
        {aba === "relatorios" && secaoRelatorios}
        {aba === "cardapio" && listaCardapio}
        {aba === "equipe" && <section className="cartao pdv-rolagem" style={{ padding: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0 }}>Equipe</h2>
            <button style={{ padding: "9px 14px" }} onClick={() => { setPessoa({ id: 0, nome: "", papel: "garcom", pin: "", login: "", senha: "", ativo: true, ponto_fixo: false }); setModal("pessoa"); }}>Nova pessoa</button>
          </div>
          <div style={{ display: "grid", gap: 6, marginTop: 14 }}>
            {[...estado.usuarios].sort((a: any, b: any) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome)).map((u: any) => <article key={u.id} className="linha-registro" style={{ opacity: u.ativo ? 1 : .55 }}>
              <span className="linha-principal"><strong>{u.nome}</strong><small>{papeis[u.papel]}{u.login ? ` · usuário ${u.login}` : ""}{u.tem_senha ? " · com senha" : ""}</small></span>
              <span className="selo" style={{ color: u.ativo ? "#34d399" : "#94a3b8", background: u.ativo ? "#052e22" : "#1e293b" }}>{u.ativo ? "Ativo" : "Desativado"}</span>
              <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <button className="secundario linha-botao" onClick={() => { setPessoa({ id: u.id, nome: u.nome, papel: u.papel, pin: "", login: u.login || "", senha: "", ativo: Boolean(u.ativo), ponto_fixo: Boolean(u.ponto_fixo) }); setModal("pessoa"); }}>Editar</button>
                {u.ativo ? (confirmarRemover === u.id ? <>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>Remover {u.nome}?</span>
                  <button className="perigo linha-botao" onClick={async () => { const dados = await agir({ acao: "salvar_usuario", id: u.id, nome: u.nome, papel: u.papel, pin: "", ativo: false }, `${u.nome} removido da equipe`); if (dados) setConfirmarRemover(null); }}>Sim, remover</button>
                  <button className="secundario linha-botao" onClick={() => setConfirmarRemover(null)}>Cancelar</button>
                </> : <button className="perigo linha-botao" onClick={() => setConfirmarRemover(u.id)}>Remover</button>)
                : <button className="secundario linha-botao" onClick={() => agir({ acao: "salvar_usuario", id: u.id, nome: u.nome, papel: u.papel, pin: "", ativo: true }, `${u.nome} reativado`)}>Reativar</button>}
              </span>
            </article>)}
          </div>
          <p style={{ color: "#64748b", fontSize: 13, margin: "12px 0 0" }}>Remover só desativa o login: pedidos, entregas e repasses antigos continuam no histórico. Dono e caixa entram com usuário e senha; garçom e cozinha podem seguir no PIN rápido.</p>
        </section>}
        {aba === "config" && <div className="painel-secao">
          <div>
            <h2 style={{ margin: "0 0 4px" }}>{configSecao === "dinheiro" ? "Dinheiro" : configSecao === "equipe" ? "Equipe e avisos" : configSecao === "codaria" ? "Só a Codaria" : "Meu restaurante"}</h2>
            <p style={{ color: "#9ca3af", margin: 0 }}>{configSecao === "codaria" ? "Assinatura, cópia na nuvem e backup. O sensível fica separado aqui, com senha mestre da Codaria onde precisa." : "Toque num cartão para ajustar. O selo mostra como está hoje."}</p>
          </div>
          <div className="acao-grade config-grade">
            {configSecao === "restaurante" && cartaoAcao("config-estabelecimento", "Estabelecimento", "Nome que aparece nas telas e na comanda", config.nome_estabelecimento || "CodariaFood")}
            {configSecao === "restaurante" && cartaoAcao("config-mesas", "Mesas e áreas", "Numeração das áreas interna e externa")}
            {configSecao === "dinheiro" && cartaoAcao("config-pagamento", "Pagamento e checkout", "Onde o cliente paga e quem fecha a mesa")}
            {configSecao === "dinheiro" && cartaoAcao("config-repasse", "Repasse dos garçons", "Porcentagem, divisão e limites por garçom", `${config.repasse_percentual || 0}%`)}
            {configSecao === "restaurante" && cartaoAcao("config-estoque", "Estoque", "Controlar quantidade dos itens ou não", config.controla_estoque === "sim" ? "Ligado" : "Desligado")}
            {configSecao === "equipe" && cartaoAcao("config-avisos", "Avisos e impressão", "Quem é avisado e o que imprime")}
            {configSecao === "dinheiro" && cartaoAcao("config-entrega", "Entrega", "Taxa cobrada nas comandas de delivery", Number(config.taxa_entrega_centavos || 0) > 0 ? reais(Number(config.taxa_entrega_centavos)) : "Sem taxa")}
            {configSecao === "equipe" && cartaoAcao("config-acesso", "Acesso e login", "Como o garçom entra: texto e senha ou PIN em ponto fixo", config.acesso_garcom === "pin_fixo" ? "Garçom no PIN fixo" : "Garçom com senha")}
            {configSecao === "codaria" && cartaoAcao("config-backup", "Backup automático", "Cópia diária dos dados, sem depender de clique", config.backup_automatico === "nao" ? "Desligado" : "Guardando sem apagar antigos")}
            {configSecao === "equipe" && cartaoAcao("config-app", "App do garçom e cozinha", "QR para baixar o app do garçom e instalar a cozinha", "QR baixa direto deste caixa")}
            {configSecao === "codaria" && cartaoAcao("config-assinatura", "Assinatura CodariaFood", "Plano, banco, vencimento e pagamento da mensalidade", estado.assinatura?.estado === "suspensa" ? "Suspensa" : estado.assinatura?.estado === "atrasada" ? "Atrasada" : estado.assinatura?.estado === "vencendo" ? "Vencendo" : estado.assinatura?.estado === "em_dia" ? "Em dia" : "Não configurada")}
            {configSecao === "restaurante" && cartaoAcao("config-self-service", "Self-service (tablet na mesa)", "Cliente abre a mesa com nome e telefone, pede pelo tablet e paga no balcão. Módulo adicional da assinatura.", config.self_service_ativo === "sim" ? "Ligado" : "Desligado")}
            {configSecao === "codaria" && cartaoAcao("config-sincronia", "Cópia na nuvem", "Backup fora do computador e acompanhamento de fora, quando há internet", config.sincronia_ativa !== "sim" ? "Desligada" : estado.sincronia?.restauracao_disponivel ? "Cópia esperando decisão" : estado.sincronia?.estado === "sincronizado" ? "Sincronizado" : estado.sincronia?.estado === "erro" ? "Precisa conferir" : "Aguardando internet")}
            {configSecao === "restaurante" && <button className="acao-cartao" onClick={() => abrirPrimeiroUso && abrirPrimeiroUso()} title="Toque para abrir as opções">
              <span className="acao-dica">Toque para abrir ›</span>
              <strong>Primeiro uso guiado</strong>
              <span>Nome, mesas, cardápio e acesso do dono, passo a passo</span>
            </button>}
          </div>
        </div>}
        {modal === "caixa" && janela("Caixa do turno", secaoCaixa, 1240)}
        {modal === "recentes" && janela("Pagamentos", <div style={{ display: "grid", gap: 14 }}>{blocoFormas}{blocoRecentes}</div>, 1240)}
        {modal === "repasse" && janela("Repasse dos garçons", blocoRepasse, 1180)}
        {modal === "despesas" && janela("Despesas e contas a pagar", blocoDespesas, 1240)}
        {modal === "exportar" && janela("Exportar e backup", blocoExportar, 980)}
        {modal === "item" && janela(item.id ? "Editar item" : "Novo item do cardápio", <div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
            <label>Categoria<select value={item.categoria_id} onChange={(e) => setItem({ ...item, categoria_id: e.target.value })}>{estado.categorias.map((c: any) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
            <label>Nome<input value={item.nome} onChange={(e) => setItem({ ...item, nome: e.target.value })} /></label>
            <label>Preço em reais<input inputMode="decimal" placeholder="28,00" value={item.preco} onChange={(e) => setItem({ ...item, preco: e.target.value })} /></label>
            <label>Adicionais separados por vírgula<input value={item.opcionais} onChange={(e) => setItem({ ...item, opcionais: e.target.value })} /></label>
            <label>Ingredientes que pode tirar<input value={item.retiradas} onChange={(e) => setItem({ ...item, retiradas: e.target.value })} /></label>
            <label>Vai para a cozinha?<select value={item.vai_cozinha || "sim"} onChange={(e) => setItem({ ...item, vai_cozinha: e.target.value })}><option value="sim">Sim, a cozinha prepara</option><option value="nao">Não, bebida ou item pronto</option></select></label>
            {controlaEstoque && <><label>Quantidade em estoque, vazio para não controlar<input inputMode="numeric" placeholder="Ex.: 20" value={item.estoque_quantidade} onChange={(e) => setItem({ ...item, estoque_quantidade: e.target.value.replace(/\D/g, "") })} /></label>
            <label>Avisar quando chegar em<input inputMode="numeric" placeholder="Ex.: 5" value={item.estoque_minimo} onChange={(e) => setItem({ ...item, estoque_minimo: e.target.value.replace(/\D/g, "") })} /></label></>}
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 16, flexWrap: "wrap" }}>
            <button onClick={async () => { const dados = await agir({ acao: "salvar_item", id: item.id, categoria_id: Number(item.categoria_id), nome: item.nome, preco_centavos: Math.round(Number(String(item.preco).replace(",", ".")) * 100), opcionais: item.opcionais, retiradas: item.retiradas, estoque_quantidade: controlaEstoque && item.estoque_quantidade !== "" ? Number(item.estoque_quantidade) : null, estoque_minimo: controlaEstoque && item.estoque_minimo !== "" ? Number(item.estoque_minimo) : 0, vai_cozinha: item.vai_cozinha || "sim" }, "Item salvo no cardápio"); if (dados) setModal(null); }}>Salvar item</button>
            <button className="secundario" onClick={() => setModal(null)}>Cancelar</button>
          </div>
        </div>, 1180)}
        {modal === "categoria" && janela("Nova categoria", <div>
          <label>Nome da categoria<input placeholder="Ex.: Lanches" value={categoria} onChange={(e) => setCategoria(e.target.value)} /></label>
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button onClick={async () => { const dados = await agir({ acao: "salvar_categoria", nome: categoria }, "Categoria criada"); if (dados) { setCategoria(""); setModal(null); } }}>Criar categoria</button>
            <button className="secundario" onClick={() => setModal(null)}>Cancelar</button>
          </div>
        </div>, 760)}
        {modal === "pessoa" && janela(pessoa.id ? "Editar pessoa" : "Nova pessoa", <div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
            <label>Nome<input value={pessoa.nome} onChange={(e) => setPessoa({ ...pessoa, nome: e.target.value })} /></label>
            <label>Função<select value={pessoa.papel} onChange={(e) => setPessoa({ ...pessoa, papel: e.target.value })}>{Object.entries(papeis as Record<string, string>).map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}</select></label>
            <label>{pessoa.id ? "Novo PIN, se quiser trocar" : "PIN"}<input inputMode="numeric" type="password" autoComplete="one-time-code" name="codariafood-pin-equipe" data-lpignore="true" data-1p-ignore="true" value={pessoa.pin} onChange={(e) => setPessoa({ ...pessoa, pin: e.target.value.replace(/\D/g, "") })} /></label>
            <label>Identificador: e-mail, apelido ou celular<input placeholder="Ex.: maria.caixa ou maria@email.com" autoComplete="off" value={pessoa.login && /^\d+$/.test(pessoa.login) ? formatarTelefone(pessoa.login) : pessoa.login || ""} onChange={(e) => setPessoa({ ...pessoa, login: mascaraIdentificador(e.target.value) })} /></label>
            <label>{pessoa.id ? "Nova senha, se quiser trocar" : "Senha"}<input type="password" autoComplete="off" name="codariafood-senha-equipe" data-lpignore="true" data-1p-ignore="true" placeholder="Pelo menos 6 caracteres" value={pessoa.senha || ""} onChange={(e) => setPessoa({ ...pessoa, senha: e.target.value })} /></label>
            {config.acesso_garcom === "pin_fixo" && pessoa.papel === "garcom" && <label>Tipo de login do garçom<select value={pessoa.ponto_fixo ? "ponto_fixo" : "mobile"} onChange={(e) => setPessoa({ ...pessoa, ponto_fixo: e.target.value === "ponto_fixo" })}><option value="mobile">Garçom mobile (celular dele)</option><option value="ponto_fixo">Ponto fixo (aparelho compartilhado: ao entrar, abre o painel para todos)</option></select></label>}
            <label>Situação<select value={pessoa.ativo ? "sim" : "nao"} onChange={(e) => setPessoa({ ...pessoa, ativo: e.target.value === "sim" })}><option value="sim">Ativo</option><option value="nao">Desativado</option></select></label>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button onClick={async () => { const dados = await agir({ acao: "salvar_usuario", ...pessoa }, "Pessoa salva"); if (dados) setModal(null); }}>Salvar pessoa</button>
            <button className="secundario" onClick={() => setModal(null)}>Cancelar</button>
          </div>
        </div>, 980)}
        {modal === "config-estabelecimento" && janela("Estabelecimento", <div>
          <label className="rotulo" style={{ marginTop: 0 }}>Nome do estabelecimento</label>
          <input placeholder="Ex.: Restaurante da Praça" value={config.nome_estabelecimento || ""} onChange={(e) => setConfig({ ...config, nome_estabelecimento: e.target.value })} />
          <p style={{ color: "#9ca3af", margin: "6px 0 0" }}>Aparece na barra lateral, no topo da tela e na comanda do cliente.</p>
          <button style={{ marginTop: 16 }} onClick={async () => { const dados = await agir({ acao: "salvar_config", config }, "Configurações salvas"); if (dados) setModal(null); }}>Salvar</button>
        </div>, 760)}
        {modal === "config-mesas" && janela("Mesas e áreas", <div>
          <p style={{ color: "#9ca3af", marginTop: 0 }}>Defina a numeração de cada área. Exemplo: internas de 1 a 20 e externas de 21 a 35. Restaurante só com área interna ou só externa: desligue a outra em "Usar esta área".</p>
          {areas.filter((area: any) => area.nome !== "Balcão / retirada" && area.nome !== "Entrega").map((area: any) => { const indice = areas.findIndex((a: any) => a.id === area.id); return ( <div key={area.id} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, alignItems: "end", marginTop: 14 }}>
            <label>Nome da área<input value={area.nome} onChange={(e) => setAreas(areas.map((a: any, i: number) => i === indice ? { ...a, nome: e.target.value } : a))} /></label>
            <label>Primeiro número<input inputMode="numeric" value={area.numero_inicial} onChange={(e) => setAreas(areas.map((a: any, i: number) => i === indice ? { ...a, numero_inicial: e.target.value } : a))} /></label>
            <label>Quantidade de mesas<input inputMode="numeric" value={area.quantidade} onChange={(e) => setAreas(areas.map((a: any, i: number) => i === indice ? { ...a, quantidade: e.target.value } : a))} /></label>
            <label>Usar esta área?<select value={area.ativa === 0 ? "nao" : "sim"} onChange={(e) => setAreas(areas.map((a: any, i: number) => i === indice ? { ...a, ativa: e.target.value === "sim" ? 1 : 0 } : a))}><option value="sim">Sim, aparece na operação</option><option value="nao">Não, desligar esta área</option></select></label>
            <button onClick={() => agir({ acao: "salvar_area", ...area }, area.ativa === 0 ? `Área ${area.nome} desligada` : `Área ${area.nome} atualizada`)}>Salvar área</button>
            {area.ativa === 0 && <p style={{ gridColumn: "1 / -1", color: "#fde68a", margin: 0 }}>Área desligada some da operação e do garçom, mas as mesas e o histórico ficam guardados. Para voltar, ligue aqui de novo. Se houver mesa aberta nela, o sistema avisa e não desliga.</p>}
          </div>); })}
        </div>, 1180)}
        {modal === "config-pagamento" && janela("Pagamento e checkout", <div>
          <label className="rotulo" style={{ marginTop: 0 }}>Onde o cliente paga?</label>
          <select value={config.pagamento_modo} onChange={(e) => setConfig({ ...config, pagamento_modo: e.target.value })}>
            <option value="caixa">Cliente paga no caixa e o caixa fecha a mesa</option>
            <option value="mesa">Cliente pode pagar na mesa com o garçom</option>
          </select>
          <label className="rotulo">Garçom pode fechar a mesa depois de receber?</label>
          <select value={config.fechamento_garcom} onChange={(e) => setConfig({ ...config, fechamento_garcom: e.target.value })}>
            <option value="nao">Não, garçom recebe na mesa e só o caixa fecha depois</option>
            <option value="sim">Sim, e o caixa confirma quando receber a comanda ou o dinheiro</option>
          </select>
          <button style={{ marginTop: 16 }} onClick={async () => { const dados = await agir({ acao: "salvar_config", config }, "Configurações salvas"); if (dados) setModal(null); }}>Salvar</button>
        </div>, 980)}
        {modal === "config-repasse" && janela("Repasse dos garçons", <div>
          <label className="rotulo" style={{ marginTop: 0 }}>Como divide a porcentagem dos garçons?</label>
          <select value={config.repasse_modo} onChange={(e) => setConfig({ ...config, repasse_modo: e.target.value })}>
            <option value="compartilhado">Divide entre todos os garçons do turno</option>
            <option value="quem_abriu">Quem abriu a mesa ganha</option>
            <option value="quem_entregou">Quem entregou o pedido ganha</option>
          </select>
          <label className="rotulo">A porcentagem é calculada sobre o quê?</label>
          <select value={config.repasse_base} onChange={(e) => setConfig({ ...config, repasse_base: e.target.value })}>
            <option value="pedido">Cada pedido: pedido de R$ 50 a 10% = R$ 5</option>
            <option value="mesa">Total da mesa: mesa de R$ 100 a 10% = R$ 10</option>
            <option value="turno">Total do turno: turno de R$ 2.000 a 10% = R$ 200 para dividir</option>
          </select>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, marginTop: 12 }}>
            <label>Porcentagem<input inputMode="numeric" value={config.repasse_percentual} onChange={(e) => setConfig({ ...config, repasse_percentual: e.target.value })} /></label>
            <label>Repasse de quem abriu: espera mínima entre mesas do mesmo garçom para contar, em minutos (não bloqueia abrir mesa)<input inputMode="numeric" value={config.cooldown_minutos} onChange={(e) => setConfig({ ...config, cooldown_minutos: e.target.value })} /></label>
            <label>Repasse de quem abriu: máximo de mesas abertas ao mesmo tempo para contar (não bloqueia abrir mesa)<input inputMode="numeric" value={config.cooldown_teto_mesas} onChange={(e) => setConfig({ ...config, cooldown_teto_mesas: e.target.value })} /></label>
          </div>
          <button style={{ marginTop: 16 }} onClick={async () => { const dados = await agir({ acao: "salvar_config", config }, "Configurações salvas"); if (dados) setModal(null); }}>Salvar</button>
        </div>, 1180)}
        {modal === "config-estoque" && janela("Estoque", <div>
          <label className="rotulo" style={{ marginTop: 0 }}>Controlar estoque dos itens?</label>
          <select value={config.controla_estoque || "nao"} onChange={(e) => setConfig({ ...config, controla_estoque: e.target.value })}>
            <option value="nao">Não, meu estabelecimento não controla quantidade</option>
            <option value="sim">Sim, quero quantidade por item com baixa automática</option>
          </select>
          {config.controla_estoque === "sim" && <><label className="rotulo">Bloquear pedido de item sem estoque?</label>
          <select value={config.bloqueio_estoque || "nao"} onChange={(e) => setConfig({ ...config, bloqueio_estoque: e.target.value })}>
            <option value="nao">Não, só avisar que acabou</option>
            <option value="sim">Sim, não deixar lançar sem estoque</option>
          </select>
          <p style={{ color: "#9ca3af" }}>A quantidade de cada item fica no Cardápio, ao editar o item. Item sem quantidade preenchida não é controlado.</p></>}
          <button style={{ marginTop: 16 }} onClick={async () => { const dados = await agir({ acao: "salvar_config", config }, "Configurações salvas"); if (dados) setModal(null); }}>Salvar</button>
        </div>, 980)}
        {modal === "config-avisos" && janela("Avisos e impressão", <div>
          <p style={{ color: "#9ca3af", marginTop: 0 }}>Sons de aviso, cada tela com o seu:</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 12 }}>
            <label>Na cozinha, quando chegar pedido novo?<select value={config.som_cozinha_novo || "sim"} onChange={(e) => setConfig({ ...config, som_cozinha_novo: e.target.value })}><option value="sim">Tocar som</option><option value="nao">Sem som</option></select></label>
            <label>Como é o aviso na cozinha?<select value={config.som_cozinha_intensidade || "forte_repetindo"} onChange={(e) => setConfig({ ...config, som_cozinha_intensidade: e.target.value })}><option value="normal">Normal, dois bipes</option><option value="forte">Forte, três bipes agudos</option><option value="forte_repetindo">Forte repetindo até iniciar o preparo</option></select></label>
            <label>No garçom, quando o pedido ficar pronto?<select value={config.som_pronto_garcom || "sim"} onChange={(e) => setConfig({ ...config, som_pronto_garcom: e.target.value })}><option value="sim">Tocar som</option><option value="nao">Sem som</option></select></label>
            <label>No caixa, quando o pedido ficar pronto?<select value={config.som_pronto_pdv || "sim"} onChange={(e) => setConfig({ ...config, som_pronto_pdv: e.target.value })}><option value="sim">Tocar som</option><option value="nao">Sem som</option></select></label>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 12, marginTop: 12 }}>
            <label>Imprimir pedidos quando não houver tela na cozinha?<select value={config.impressora_pedidos} onChange={(e) => setConfig({ ...config, impressora_pedidos: e.target.value })}><option value="nao">Não</option><option value="sim">Sim</option></select></label>
            <label>Imprimir prestação no fechamento?<select value={config.impressora_fechamento} onChange={(e) => setConfig({ ...config, impressora_fechamento: e.target.value })}><option value="sim">Sim</option><option value="nao">Não</option></select></label>
          </div>
          <button style={{ marginTop: 16 }} onClick={async () => { const dados = await agir({ acao: "salvar_config", config }, "Configurações salvas"); if (dados) setModal(null); }}>Salvar</button>
        </div>, 980)}
        {modal === "config-self-service" && janela("Self-service (tablet na mesa)", <div>
          <p style={{ color: "#9ca3af", marginTop: 0 }}>Um tablet por mesa: o cliente abre a mesa com nome e telefone obrigatórios, pede pelo cardápio, chama o garçom e fecha a conta pelo tablet. O pagamento é no balcão: ao fechar, a mesa pisca no PDV com alarme até o caixa concluir o pagamento ou reabrir. Só funciona com o módulo self-service ativo na assinatura (adicional mensal) e com esta chave ligada.</p>
          <label className="rotulo" style={{ marginTop: 0 }}>Self-service neste restaurante?</label>
          <select value={config.self_service_ativo || "nao"} onChange={(e) => setConfig({ ...config, self_service_ativo: e.target.value })}>
            <option value="nao">Desligado, nada muda no fluxo atual</option>
            <option value="sim">Ligado, tablets de mesa podem pedir</option>
          </select>
          <button style={{ marginTop: 16 }} onClick={async () => { const dados = await agir({ acao: "salvar_config", config }, "Configurações salvas"); if (dados) setModal(null); }}>Salvar</button>
          <hr style={{ borderColor: "rgba(255,255,255,.12)", margin: "22px 0" }} />
          <h3 style={{ marginTop: 0 }}>Vincular tablet a uma mesa</h3>
          <p style={{ color: "#9ca3af" }}>Gere o vínculo e abra o endereço gerado no tablet daquela mesa, uma única vez. Gerar de novo substitui o vínculo anterior da mesa.</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <input inputMode="numeric" placeholder="Número da mesa" value={tabletMesa} onChange={(e) => setTabletMesa(e.target.value.replace(/\D/g, ""))} style={{ maxWidth: 180 }} />
            <button onClick={async () => { const dados = await agir({ acao: "vincular_tablet", numero: Number(tabletMesa) }, `Tablet vinculado à mesa ${tabletMesa}`); if (dados?.tablet_token) setTabletLink(`${window.location.origin}/tablet?token=${dados.tablet_token}`); }}>Gerar vínculo</button>
            <button className="perigo" onClick={async () => { await agir({ acao: "desvincular_tablet", numero: Number(tabletMesa) }, `Tablet da mesa ${tabletMesa} desvinculado`); setTabletLink(""); }}>Desvincular</button>
          </div>
          {tabletLink && <p style={{ wordBreak: "break-all", background: "#1e293b", borderRadius: 12, padding: 14, fontWeight: 700 }}>Abra no tablet da mesa {tabletMesa}:<br />{tabletLink}</p>}
        </div>, 980)}
        {modal === "config-entrega" && janela("Entrega", <div>
          <label className="rotulo" style={{ marginTop: 0 }}>Taxa de entrega em reais</label>
          <input inputMode="decimal" placeholder="Ex.: 8,00" value={config.taxa_entrega_centavos === undefined || config.taxa_entrega_centavos === "" ? "" : String(Number(config.taxa_entrega_centavos) / 100).replace(".", ",")} onChange={(e) => setConfig({ ...config, taxa_entrega_centavos: e.target.value === "" ? "0" : String(Math.round(Number(e.target.value.replace(",", ".")) * 100) || 0) })} />
          <p style={{ color: "#9ca3af" }}>Entra no total de cada comanda de entrega aberta depois de salvar. Deixe zero para não cobrar taxa.</p>
          <button style={{ marginTop: 16 }} onClick={async () => { const dados = await agir({ acao: "salvar_config", config }, "Configurações salvas"); if (dados) setModal(null); }}>Salvar</button>
        </div>, 760)}
        {modal === "config-acesso" && janela("Acesso e login", <div>
          <p style={{ color: "#9ca3af", marginTop: 0 }}>Dono e caixa entram com texto e senha. Cozinha mantém o PIN simples. Para o garçom, escolha:</p>
          <label className="rotulo" style={{ marginTop: 0 }}>Como o garçom entra?</label>
          <select value={config.acesso_garcom || "texto_senha"} onChange={(e) => setConfig({ ...config, acesso_garcom: e.target.value })}>
            <option value="texto_senha">Texto e senha no aparelho do garçom (e-mail, apelido ou celular)</option>
            <option value="pin_fixo">PIN em ponto fixo: painel sem login, PIN ao confirmar e entregar</option>
          </select>
          <p style={{ color: "#9ca3af" }}>Com o ponto fixo ligado, em Equipe o dono marca quais logins de garçom são ponto fixo. Ao entrar na tela de login normal com um login marcado, abre direto o painel compartilhado: vários garçons usam o mesmo aparelho, cada um monta o pedido e se identifica com o próprio usuário e senha ao confirmar e entregar. Login de garçom sem a marca entra no garçom mobile. Desligando aqui, o campo some do cadastro e todo garçom entra no mobile.</p>
          <button style={{ marginTop: 16 }} onClick={async () => { const dados = await agir({ acao: "salvar_config", config }, "Configurações salvas"); if (dados) setModal(null); }}>Salvar</button>
        </div>, 980)}
        {modal === "config-app" && janela("App do garçom e cozinha", <div>
          <p style={{ color: "#9ca3af", marginTop: 0 }}>Garçom usa o app no celular, com aviso sonoro mesmo com o app minimizado. A cozinha instala pelo navegador, sem baixar arquivo, e fica com a tela aberta o expediente todo.</p>
          <label className="rotulo" style={{ marginTop: 0 }}>Endereço externo do app do garçom (opcional)</label>
          <input placeholder="https://.../codariafood-garcom.apk" value={config.url_apk_garcom || ""} onChange={(e) => setConfig({ ...config, url_apk_garcom: e.target.value })} />
          <p style={{ color: "#9ca3af" }}>Sem preencher nada, o QR baixa o app direto deste caixa, pela rede do restaurante, mesmo sem internet. Só cole um endereço aqui se o arquivo ficar guardado fora, num link público.</p>
          <button onClick={async () => { const dados = await agir({ acao: "salvar_config", config }, "Endereço do app salvo"); if (dados) setModal(null); }}>Salvar endereço</button>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 16, marginTop: 20 }}>
            <section style={{ background: "#1e293b", borderRadius: 16, padding: 18, textAlign: "center" }}>
              <h3 style={{ marginTop: 0 }}>App do garçom{qrApp.versaoApk ? ` · versão ${qrApp.versaoApk}` : ""}</h3>
              {qrApp.apkDisponivel || config.url_apk_garcom ? (qrApp.apk ? <img src={qrApp.apk} alt="QR para baixar o app do garçom" width={220} height={220} style={{ borderRadius: 12 }} /> : <p style={{ color: "#fde68a", fontWeight: 700 }}>Gerando o QR de download...</p>) : <p style={{ color: "#fca5a5", lineHeight: 1.6, fontWeight: 700 }}>O arquivo do app ainda não está neste caixa, por isso o QR de download não aparece. Atualize o CodariaFood ou cole um endereço externo acima.</p>}
              <p style={{ color: "#cbd5e1", lineHeight: 1.6 }}>Aponte a câmera do celular, baixe e instale. Como o app não vem da loja, o Android pode pedir para permitir a instalação: toque em permitir. O QR já aponta para o endereço de rede deste caixa{qrApp.enderecoCaixa ? <>: <strong style={{ color: "#fff" }}>{qrApp.enderecoCaixa.replace("http://", "")}</strong></> : ""}. Na primeira abertura, o app procura o caixa sozinho na rede; se pedir o endereço, informe esse mesmo.</p>
            </section>
            <section style={{ background: "#1e293b", borderRadius: 16, padding: 18, textAlign: "center" }}>
              <h3 style={{ marginTop: 0 }}>Cozinha no tablet ou monitor</h3>
              {qrApp.pwa && <img src={qrApp.pwa} alt="QR para abrir o CodariaFood e instalar a cozinha" width={220} height={220} style={{ borderRadius: 12 }} />}
              <p style={{ color: "#cbd5e1", lineHeight: 1.6 }}>Aponte a câmera, abra no navegador e toque em instalar o app ou adicionar à tela inicial. Depois entre com o PIN da cozinha. No monitor secundário do próprio caixa, use o botão Abrir cozinha na Operação, sem PIN.</p>
            </section>
          </div>
        </div>, 1180)}
        {modal === "config-assinatura" && janela("Assinatura CodariaFood", <div className="copia-nuvem">
          <p className="copia-nuvem-sub">Tudo numa tela só, sem rolagem. Plano, preço e banco vêm do painel da Codaria; aqui o dono só acompanha e paga.</p>
          <div className="tela-grade">
            <section className="tela-coluna">
              <strong>Assinatura</strong>
              <p style={{ fontWeight: 800, fontSize: 19, margin: 0, color: estado.assinatura?.suspensa || estado.assinatura?.estado === "atrasada" || estado.assinatura?.estado === "cancelada" ? "#fca5a5" : estado.assinatura?.estado === "vencendo" ? "#fde68a" : "#6ee7b7" }}>
                {estado.assinatura?.estado === "suspensa" ? "Assinatura suspensa por atraso" : estado.assinatura?.estado === "cancelada" ? "Assinatura cancelada" : estado.assinatura?.estado === "atrasada" ? `Mensalidade atrasada há ${estado.assinatura.dias_atraso} dia(s)` : estado.assinatura?.estado === "vencendo" ? `Mensalidade vence em ${estado.assinatura.dias_para_vencer} dia(s)` : estado.assinatura?.estado === "em_dia" ? "Assinatura em dia" : "Assinatura ainda não configurada pela Codaria"}
              </p>
              <div style={{ display: "grid", gap: 8, color: "#cbd5e1" }}>
                <span>Plano: <strong>{estado.assinatura?.plano_nome || estado.assinatura?.plano || "a definir no painel"}</strong>{estado.assinatura?.valor_centavos ? ` · ${reais(estado.assinatura.valor_centavos)}/mês` : ""}</span>
                <span>Banco: <strong>{estado.assinatura?.banco === "dedicado" ? "dedicado" : "compartilhado incluso"}</strong>{estado.assinatura?.banco_valor_centavos ? ` · ${reais(estado.assinatura.banco_valor_centavos)}/mês` : ""}</span>
                {estado.assinatura?.competencia && <span>Mensalidade: <strong>{estado.assinatura.competencia.split("-").reverse().join("/")}</strong>{estado.assinatura?.vencimento ? <> · vence em <strong>{estado.assinatura.vencimento.slice(0, 10).split("-").reverse().join("/")}</strong></> : ""}{modoPagamento ? <> · {modoPagamento === "recorrente" ? "recorrente no cartão" : "pagamento manual"}</> : ""}</span>}
                {totalMensalCentavos > 0 && <span>Total mensal: <strong>{reais(totalMensalCentavos)}/mês</strong>{estado.assinatura?.banco_valor_centavos ? " (plano + banco dedicado)" : ""}</span>}
                {proximoVencimento && <span>Próximo vencimento: <strong>{dataBr(proximoVencimento)}</strong></span>}
                <span>Suspensão após {estado.assinatura?.dias_suspensao ?? 15} dias de atraso, como no contrato. Comandas abertas sempre podem ser encerradas e os dados nunca são apagados.</span>
                {estado.assinatura?.ultima_conferencia && <span>Última conferência com a Codaria: {hora(estado.assinatura.ultima_conferencia)}</span>}
              </div>
              <strong>Cobrança</strong>
              <span style={{ color: "#cbd5e1" }}>{mensagemMensalidade}{estado.pagamentos?.cobranca?.valor_centavos ? ` Valor: ${reais(estado.pagamentos.cobranca.valor_centavos)}.` : ""}</span>
              {estado.pagamentos?.erro && <p style={{ color: "#fca5a5", margin: 0 }}>{estado.pagamentos.erro}</p>}
              {config.pagamentos_configurada === "sim" ? <>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
                  {!mensalidadeQuitada && modoPagamento !== "recorrente" && <label>Pagar com<select value={metodoCobranca} onChange={(e) => setMetodoCobranca(e.target.value)}>
                    <option value="ambos">Cartão ou boleto</option>
                    <option value="cartao">Só cartão</option>
                    <option value="boleto">Só boleto</option>
                  </select></label>}
                  {!listaCobrancas.length && !mensalidadeQuitada && (linkPagar && !cobrancaEncerrada ? <a href={linkPagar} target="_blank" rel="noreferrer"><button>Pagar</button></a> : <button onClick={async () => { await agir({ acao: "pagamentos_criar_cobranca", metodo: modoPagamento === "recorrente" ? "cartao" : metodoCobranca }, "Cobrança pronta. Toque em Pagar."); }}>Pagar</button>)}
                  <button className="secundario" onClick={async () => { await agir({ acao: "pagamentos_conferir" }, "Pagamento conferido com a Codaria"); }}>{mensalidadeQuitada || cobrancaEncerrada ? "Conferir" : "Já paguei, conferir"}</button>
                </div>
                <p style={{ color: "#9ca3af", margin: 0 }}>Depois de pagar, toque em conferir: a confirmação libera a assinatura aqui. Sem internet, o sistema segue com a última informação conhecida e nada para na operação.</p>
                {estado.pagamentos?.lista_erro && <p style={{ color: "#fde68a", margin: 0 }}>{listaCobrancas.length ? "A lista completa não atualizou agora; ao lado está a última conhecida." : "A lista completa de cobranças ainda não está disponível; vale a mensalidade acima."}</p>}
              </> : <>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  {linkPagar && <a href={linkPagar} target="_blank" rel="noreferrer"><button>Pagar</button></a>}
                  <button className="secundario" onClick={async () => { await agir({ acao: "sincronizar_agora" }, "Assinatura conferida com a Codaria"); }}>Conferir agora</button>
                </div>
                <p style={{ color: "#9ca3af", margin: 0 }}>A conferência usa a mesma conexão da cópia na nuvem e a mesma chave do restaurante. Sem internet, o sistema segue com a última informação conhecida.</p>
              </>}
            </section>
            <section className="tela-coluna">
              <strong>Cobranças pendentes</strong>
              {cobrancasPendentes.length ? <>
                <div className="tela-lista">{cobrancasPendentes.slice(paginaPendentes * 3, paginaPendentes * 3 + 3).map(linhaCobranca)}</div>
                {cobrancasPendentes.length > 3 && <div className="tela-paginas">
                  <button className="secundario" disabled={paginaPendentes === 0} onClick={() => setPaginaPendentes(Math.max(0, paginaPendentes - 1))}>‹ Anteriores</button>
                  <small style={{ color: "#9ca3af" }}>Página {paginaPendentes + 1} de {Math.ceil(cobrancasPendentes.length / 3)} · 3 por página</small>
                  <button className="secundario" disabled={(paginaPendentes + 1) * 3 >= cobrancasPendentes.length} onClick={() => setPaginaPendentes(paginaPendentes + 1)}>Próximas ›</button>
                </div>}
              </> : <p style={{ color: "#9ca3af", margin: 0 }}>{listaCobrancas.length ? "Nenhuma cobrança pendente." : "Sem lista da Codaria por enquanto; toque em conferir quando houver internet."}</p>}
              {implementacaoPendente.length > 0 && <>
                <strong>Implementação</strong>
                <p style={{ color: "#9ca3af", margin: 0 }}>Valor fechado, separado da mensalidade, sem multa nem juros.</p>
                <div className="tela-lista">{implementacaoPendente.slice(0, 2).map(linhaCobranca)}</div>
              </>}
              <strong>Histórico de pagamentos</strong>
              {historicoPagos.length ? <>
                <div className="tela-lista">{historicoPagos.slice(paginaHistorico * 3, paginaHistorico * 3 + 3).map(linhaCobranca)}</div>
                {historicoPagos.length > 3 && <div className="tela-paginas">
                  <button className="secundario" disabled={paginaHistorico === 0} onClick={() => setPaginaHistorico(Math.max(0, paginaHistorico - 1))}>‹ Anteriores</button>
                  <small style={{ color: "#9ca3af" }}>Página {paginaHistorico + 1} de {Math.ceil(historicoPagos.length / 3)} · 3 por página</small>
                  <button className="secundario" disabled={(paginaHistorico + 1) * 3 >= historicoPagos.length} onClick={() => setPaginaHistorico(paginaHistorico + 1)}>Próximas ›</button>
                </div>}
              </> : <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum pagamento registrado ainda.</p>}
              {estado.pagamentos?.lista_atualizada_em && <small style={{ color: "#9ca3af" }}>Lista conferida com a Codaria às {hora(estado.pagamentos.lista_atualizada_em)}.</small>}
            </section>
          </div>
          <div className="tela-rodape">
            <span style={{ color: "#9ca3af", maxWidth: 760 }}><strong style={{ color: "#f1f5f9" }}>Conexão de cobrança da Codaria.</strong> {config.pagamentos_configurada === "sim" ? "Conectada: a mensalidade é gerada e conferida direto com a Codaria." : "Ainda não conectada. O dono não precisa gerar nem colar chave: endereço e chave do caixa chegam sozinhos no primeiro acesso do dono com o login do CRM e valem para a cópia na nuvem e para a cobrança. Se continuar assim depois desse acesso, fale com a Codaria; não gere chave nova por conta própria."} A chave nunca aparece nas telas da equipe.</span>
            {!suporteAberto && <button className="secundario" onClick={() => { setSuporteAberto(true); }}>Suporte Codaria</button>}
          </div>
          {suporteAberto && !suporteLiberado && <div className="copia-nuvem-suporte"><strong>Suporte Codaria</strong><span style={{ color: "#9ca3af" }}>A senha mestra da Codaria é local deste caixa, só para a Codaria alterar esta conexão; não é a senha do dono nem a do CRM.</span><label>{config.senha_mestre_definida === "sim" ? "Senha mestre da Codaria" : "Definir a senha mestre da Codaria (mínimo 8 caracteres)"}<input type="password" autoComplete="off" name="codariafood-senha-mestre-suporte" data-lpignore="true" data-1p-ignore="true" placeholder={config.senha_mestre_definida === "sim" ? "Só a Codaria abre o suporte" : "Este caixa ainda não tem senha mestre"} value={senhaMestre} onChange={(e) => setSenhaMestre(e.target.value)} /></label><div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><button onClick={liberarSuporte}>Liberar suporte</button><button className="secundario" onClick={() => { setSuporteAberto(false); setSenhaMestre(""); }}>Fechar suporte</button></div></div>}
          {suporteAberto && suporteLiberado && <div className="copia-nuvem-suporte">
            <strong>Suporte Codaria liberado</strong>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 12 }}>
              <label>Endereço da cobrança<input placeholder="https://..." value={config.pagamentos_endereco || ""} onChange={(e) => setConfig({ ...config, pagamentos_endereco: e.target.value })} /></label>
              <label>Chave de cobrança do restaurante<input type="password" autoComplete="off" placeholder={config.pagamentos_tem_chave === "sim" ? "Já guardada, preencha só para trocar" : "Cole a chave recebida"} value={config.pagamentos_chave || ""} onChange={(e) => setConfig({ ...config, pagamentos_chave: e.target.value })} /></label>
              {config.senha_mestre_definida === "sim" ? <label>Senha mestre da Codaria<input type="password" autoComplete="off" placeholder="Só a Codaria altera esta configuração" value={senhaMestre} onChange={(e) => setSenhaMestre(e.target.value)} /></label> : null}
              <label>{config.senha_mestre_definida === "sim" ? "Nova senha mestre, só para trocar" : "Definir a senha mestre da Codaria"}<input type="password" autoComplete="off" name="codariafood-nova-senha-mestre" data-lpignore="true" data-1p-ignore="true" placeholder="Mínimo de 8 caracteres" value={novaSenhaMestre} onChange={(e) => setNovaSenhaMestre(e.target.value)} /></label>
            </div>
            <p style={{ color: "#fde68a", margin: 0 }}>{config.senha_mestre_definida === "sim" ? "Este caixa já tem senha mestre definida. Informe a atual para alterar; não existe senha padrão." : "Este caixa ainda não tem senha mestre. O campo acima cria a primeira agora: escolha uma senha da Codaria com pelo menos 8 caracteres e guarde. Não existe senha padrão para procurar."}</p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button className="secundario" onClick={async () => { const dados = await agir({ acao: "salvar_config", config, senha_mestre: senhaMestre, nova_senha_mestre: novaSenhaMestre }, "Conexão de cobrança salva"); if (dados) { setConfig({ ...dados.config, pagamentos_chave: "", sincronia_chave: "" }); setSenhaMestre(""); setNovaSenhaMestre(""); } }}>Salvar conexão</button>
              {config.pagamentos_configurada === "sim" && <button className="secundario" onClick={async () => { await agir({ acao: "pagamentos_conferir" }, "Assinatura conferida com a Codaria"); }}>Conferir assinatura</button>}
              <button className="secundario" onClick={() => { setSuporteAberto(false); setSuporteLiberado(false); setSenhaMestre(""); setNovaSenhaMestre(""); }}>Fechar suporte</button>
            </div>
          </div>}
        </div>, 1240)}

        {modal === "config-sincronia" && janela("Cópia na nuvem", <div className="copia-nuvem">
          <p className="copia-nuvem-sub">Tudo numa tela só, sem rolagem. O caixa segue sem internet; quando ela volta, a cópia sobe sozinha.</p>
          <div className="copia-nuvem-grade">
            <section className="copia-nuvem-coluna">
              <strong>Configuração</strong>
              <p style={{ fontWeight: 800, margin: 0, color: estado.sincronia?.estado === "sincronizado" ? "#6ee7b7" : estado.sincronia?.estado === "erro" ? "#fca5a5" : "#fde68a" }}>
                {config.sincronia_ativa !== "sim" ? "Sincronia desligada" : estado.sincronia?.restauracao_disponivel ? "Cópia da nuvem esperando decisão" : estado.sincronia?.estado === "sincronizado" ? "Sincronizado com a nuvem" : estado.sincronia?.estado === "erro" ? "Precisa conferir a configuração" : "Aguardando internet para enviar"}
                {estado.sincronia?.pendentes ? ` · ${estado.sincronia.pendentes} envio(s) na fila` : ""}
                {estado.sincronia?.ultima ? ` · último envio às ${hora(estado.sincronia.ultima)}` : ""}
              </p>
              {estado.sincronia?.erro && config.sincronia_ativa === "sim" && <p className="alerta-erro" style={{ margin: 0 }}>{estado.sincronia.erro}</p>}
              {estado.sincronia?.restauracao_disponivel && <p style={{ color: "#fde68a", fontWeight: 800, margin: 0 }}>Este computador é novo e há uma cópia guardada na nuvem. Nada foi enviado para não sobrescrever essa cópia.</p>}
              {estado.sincronia?.restauracao_pendente && <p style={{ color: "#6ee7b7", fontWeight: 800, margin: 0 }}>Cópia baixada. Reinicie o sistema para ela valer; nome, configurações e equipe voltam da cópia, sem primeiro uso.</p>}
              <label>Enviar cópia para a nuvem?<select value={config.sincronia_ativa || "nao"} onChange={(e) => setConfig({ ...config, sincronia_ativa: e.target.value })}>
                <option value="nao">Não, só neste computador</option>
                <option value="sim">Sim, quando houver internet</option>
              </select></label>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button onClick={async () => { const dados = await agir({ acao: "salvar_config", config: { sincronia_ativa: config.sincronia_ativa }, senha_mestre: senhaMestre, nova_senha_mestre: novaSenhaMestre }, "Configurações salvas"); if (dados) { setConfig({ ...dados.config, sincronia_chave: "" }); } }}>Salvar</button>
                <button className="secundario" onClick={async () => { await agir({ acao: "sincronizar_agora" }, "Envio para a nuvem conferido"); }}>Enviar agora</button>
                <button className="secundario" onClick={() => { setSuporteAberto(!suporteAberto); }}>Suporte Codaria</button>
              </div>
              {suporteAberto && !suporteLiberado && <div className="copia-nuvem-suporte">
                <strong>Suporte Codaria</strong>
                <span style={{ color: "#9ca3af" }}>Chave de acesso e senha mestre ficam fora da operação normal. Informe a senha mestre para abrir o suporte.</span>
                <label>{config.senha_mestre_definida === "sim" ? "Senha mestre da Codaria" : "Definir a senha mestre da Codaria (mínimo 8 caracteres)"}<input type="password" autoComplete="off" name="codariafood-senha-mestre-suporte" data-lpignore="true" data-1p-ignore="true" placeholder={config.senha_mestre_definida === "sim" ? "Só a Codaria abre o suporte" : "Este caixa ainda não tem senha mestre"} value={senhaMestre} onChange={(e) => setSenhaMestre(e.target.value)} /></label>
                <button onClick={liberarSuporte}>Liberar suporte</button>
              </div>}
              {suporteAberto && suporteLiberado && <div className="copia-nuvem-suporte">
                <strong>Suporte Codaria liberado</strong>
                <label>Endereço do serviço<input placeholder="https://..." value={config.sincronia_endereco || ""} onChange={(e) => setConfig({ ...config, sincronia_endereco: e.target.value })} /></label>
                <label>Chave de acesso do restaurante<input type="password" autoComplete="off" placeholder={config.sincronia_tem_chave === "sim" ? "Já guardada, preencha só para trocar" : "Cole a chave recebida"} value={config.sincronia_chave || ""} onChange={(e) => setConfig({ ...config, sincronia_chave: e.target.value })} /></label>
                <span style={{ color: "#9ca3af" }}>Endereço e chave são gravados sozinhos no primeiro acesso do dono. A chave nunca aparece nas telas da equipe.</span>
                {config.senha_mestre_definida === "sim"
                  ? <label>Nova senha mestre, só para trocar<input type="password" autoComplete="off" name="codariafood-nova-senha-mestre" data-lpignore="true" data-1p-ignore="true" placeholder="Mínimo de 8 caracteres" value={novaSenhaMestre} onChange={(e) => setNovaSenhaMestre(e.target.value)} /></label>
                  : <label>Definir a senha mestre da Codaria<input type="password" autoComplete="off" name="codariafood-nova-senha-mestre" data-lpignore="true" data-1p-ignore="true" placeholder="Mínimo de 8 caracteres" value={novaSenhaMestre} onChange={(e) => setNovaSenhaMestre(e.target.value)} /></label>}
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button className="secundario" onClick={async () => { const dados = await agir({ acao: "salvar_config", config, senha_mestre: senhaMestre, nova_senha_mestre: novaSenhaMestre }, "Suporte salvo"); if (dados) { setConfig({ ...dados.config, sincronia_chave: "" }); setNovaSenhaMestre(""); } }}>Salvar suporte</button>
                  <button className="secundario" onClick={() => { setSuporteAberto(false); setSuporteLiberado(false); setSenhaMestre(""); setNovaSenhaMestre(""); }}>Fechar suporte</button>
                </div>
              </div>}
              {estado.sincronia?.registros?.length > 0 && <small style={{ color: "#9ca3af" }}>Último envio: {hora(estado.sincronia.registros[0].enviado_em)} · {estado.sincronia.registros[0].tipo === "snapshot" ? "Cópia completa" : estado.sincronia.registros[0].tipo === "espelho" ? "Tabelas do restaurante" : "Registros novos"}</small>}
            </section>
            <section className="copia-nuvem-coluna">
              <strong>Cópias guardadas na nuvem</strong>
              {copiasNuvem === null
                ? <><p style={{ color: "#9ca3af", margin: 0 }}>Confira as cópias guardadas para restaurar este restaurante.</p><button className="secundario" disabled={carregandoCopias} onClick={verCopiasNuvem}>{carregandoCopias ? "Conferindo cópias..." : "Ver cópias guardadas na nuvem"}</button></>
                : copiasNuvem.length === 0
                  ? <p style={{ color: "#fde68a", fontWeight: 700, margin: 0 }}>Nenhuma cópia guardada na nuvem para este restaurante ainda.</p>
                  : <>
                    <div className="copia-nuvem-lista">
                      {copiasNuvem.slice(paginaCopias * 4, paginaCopias * 4 + 4).map((copia: any, indice: number) => <label key={copia.chave} className={copiaEscolhida === copia.chave ? "copia-nuvem-item escolhida" : "copia-nuvem-item"}>
                        <input type="radio" name="copia-nuvem" checked={copiaEscolhida === copia.chave} onChange={() => setCopiaEscolhida(copia.chave)} />
                        <span>
                          <strong>{copia.criado_em ? new Date(copia.criado_em).toLocaleString("pt-BR") : "Data não registrada"}</strong>
                          {copia.deste_computador ? " · deste computador" : " · outro computador"}
                          {paginaCopias === 0 && indice === 0 && <em className="copia-nuvem-recente">mais recente</em>}
                          <br /><small style={{ color: "#9ca3af" }}>Instalação {String(copia.instalacao || "").slice(0, 8) || "não registrada"} · {tamanhoCopia(Number(copia.tamanho_bytes) || 0)}{copia.destino ? ` · ${copia.destino === "dedicado" ? "banco dedicado" : "master"}` : ""}</small>
                        </span>
                      </label>)}
                    </div>
                    <div className="copia-nuvem-paginas">
                      <button className="secundario" disabled={paginaCopias === 0} onClick={() => setPaginaCopias(Math.max(0, paginaCopias - 1))}>‹ Anteriores</button>
                      <small style={{ color: "#9ca3af" }}>Página {paginaCopias + 1} de {Math.max(1, Math.ceil(copiasNuvem.length / 4))} · 4 cópias por página</small>
                      <button className="secundario" disabled={(paginaCopias + 1) * 4 >= copiasNuvem.length} onClick={() => setPaginaCopias(paginaCopias + 1)}>Próximas ›</button>
                    </div>
                  </>}
            </section>
          </div>
          <div className="copia-nuvem-rodape">
            <span style={{ color: "#9ca3af" }}>A cópia escolhida vale ao reiniciar o sistema. Os dados atuais ficam em backup.</span>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
              {(estado.sincronia?.restauracao_disponivel || estado.sincronia?.restauracao_aguardando) && (!confirmarZero
                ? <button className="perigo" onClick={() => setConfirmarZero(true)}>Começar do zero</button>
                : <>{campoSenhaMestreConfirmacao}<button className="perigo" onClick={async () => { const dados = await agir({ acao: "sincronia_comecar_do_zero", confirmou_comecar_do_zero: true, ...credencialMestre }, "Este computador começa do zero; a cópia dele vai para a nuvem"); if (dados) setConfirmarZero(false); }}>Sim, começar do zero</button><button className="secundario" onClick={() => setConfirmarZero(false)}>Cancelar</button></>)}
              {!confirmarRestauracao
                ? <button className="secundario" onClick={() => setConfirmarRestauracao(true)}>Restaurar cópia completa (reserva)</button>
                : <>{campoSenhaMestreConfirmacao}<button className="perigo" onClick={async () => { const dados = await agir({ acao: "restaurar_nuvem", confirmou_restauracao: true, ...credencialMestre, copia_chave: copiaEscolhida }, "Cópia baixada: reinicie o sistema para ela valer"); if (dados) setConfirmarRestauracao(false); }}>Sim, baixar</button><button className="secundario" onClick={() => setConfirmarRestauracao(false)}>Cancelar</button></>}
              {!confirmarRestauracaoTabelas
                ? <button onClick={() => setConfirmarRestauracaoTabelas(true)}>Restaurar das tabelas</button>
                : <>{campoSenhaMestreConfirmacao}<button className="perigo" onClick={async () => { const dados = await agir({ acao: "restaurar_tabelas_nuvem", confirmou_restauracao: true, ...credencialMestre }, "Tabelas baixadas: reinicie o sistema para valer; a equipe entra com o mesmo PIN/senha"); if (dados) setConfirmarRestauracaoTabelas(false); }}>Sim, restaurar das tabelas</button><button className="secundario" onClick={() => setConfirmarRestauracaoTabelas(false)}>Cancelar</button></>}
            </div>
          </div>
        </div>, 1180)}
        {modal === "config-backup" && janela("Backup automático", <div>
          <p style={{ color: "#9ca3af", marginTop: 0 }}>Todo dia o sistema guarda sozinho uma cópia dos dados. Se o computador der problema, essa cópia recupera mesas, cardápio, equipe e financeiro.</p>
          <label className="rotulo" style={{ marginTop: 0 }}>Backup automático diário?</label>
          <select value={config.backup_automatico || "sim"} onChange={(e) => setConfig({ ...config, backup_automatico: e.target.value })}>
            <option value="sim">Sim, guardar todo dia</option>
            <option value="nao">Não, eu cuido disso</option>
          </select>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12, marginTop: 12 }}>
            <label>Pasta dos backups, vazio para a pasta do sistema<input placeholder="Ex.: D:\\Backups ou /home/caixa/backups" value={config.backup_pasta || ""} onChange={(e) => setConfig({ ...config, backup_pasta: e.target.value })} /></label>
            <p style={{ color: "#9ca3af", margin: 0, alignSelf: "center" }}>Backup antigo nunca é apagado automaticamente.</p>
          </div>
          <p style={{ color: "#9ca3af" }}>Dica: pasta em outro disco ou pendrive protege mais que a mesma pasta do sistema.</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button onClick={async () => { const dados = await agir({ acao: "salvar_config", config }, "Configurações salvas"); if (dados) setModal(null); }}>Salvar</button>
            <button className="secundario" onClick={async () => { await agir({ acao: "salvar_config", config }, "Configurações salvas"); const dados = await agir({ acao: "backup_agora" }, "Backup guardado"); }}>Fazer backup agora</button>
          </div>
        </div>, 980)}
    </div>
  );
}
