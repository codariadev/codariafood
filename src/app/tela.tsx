"use client";
import { useEffect, useRef, useState } from "react";

type Estado = any;
const reais = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const papeis: Record<string, string> = { dono: "Dono", recepcionista: "Recepcionista", cozinha: "Cozinha", garcom: "Garçom" };
const estadosPedido: Record<string, { nome: string; cor: string; fundo: string }> = {
  feito: { nome: "Aguardando preparo", cor: "#fcd34d", fundo: "rgba(251,191,36,.14)" },
  preparo: { nome: "Em preparo", cor: "#c4b5fd", fundo: "rgba(167,139,250,.16)" },
  finalizado: { nome: "Pronto para entregar", cor: "#6ee7b7", fundo: "rgba(52,211,153,.14)" },
  entregue: { nome: "Entregue", cor: "#9ca3af", fundo: "rgba(156,163,175,.14)" },
};
const hora = (iso?: string | null) => iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—";
const minutos = (de?: string | null, ate?: string | null) => {
  if (!de) return null;
  const fim = ate ? new Date(ate).getTime() : Date.now();
  return Math.max(0, Math.round((fim - new Date(de).getTime()) / 60000));
};
const lista = (texto: string) => (texto || "").split(",").map((x) => x.trim()).filter(Boolean);
const estadosMesa: Record<string, { nome: string; cor: string; fundo: string }> = {
  livre: { nome: "Livre", cor: "#9ca3af", fundo: "#1f2937" },
  aberta: { nome: "Aberta", cor: "#c4b5fd", fundo: "rgba(167,139,250,.18)" },
  checkout: { nome: "Checkout · aguardando caixa", cor: "#fdba74", fundo: "rgba(249,115,22,.22)" },
  limpeza: { nome: "Aguardando limpeza", cor: "#fde68a", fundo: "rgba(245,158,11,.28)" },
};

export default function Home({ rota = "geral" }: { rota?: string }) {
  const [estado, setEstado] = useState<Estado>(null);
  const [pin, setPin] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [areas, setAreas] = useState<any[]>([]);
  const [config, setConfig] = useState<any>({});
  const [item, setItem] = useState<any>({ id: 0, categoria_id: "", nome: "", preco: "", opcionais: "", retiradas: "" });
  const [categoria, setCategoria] = useState("");
  const [pessoa, setPessoa] = useState<any>({ id: 0, nome: "", papel: "garcom", pin: "", ativo: true });
  const [aba, setAba] = useState("operacao");
  const [mesaSelecionada, setMesaSelecionada] = useState<number | null>(null);
  const [pedidoSelecionado, setPedidoSelecionado] = useState<number | null>(null);
  const [numeroDigitado, setNumeroDigitado] = useState("");
  const [rascunho, setRascunho] = useState<any[]>([]);
  const [itemMontando, setItemMontando] = useState<any>(null);
  const [categoriaSelecionada, setCategoriaSelecionada] = useState<number | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const estadoRef = useRef<Estado>(null);
  estadoRef.current = estado;

  const chaveSessao = `codariafood_sessao_${rota}`;
  function cabecalhos() {
    const token = rota === "geral" ? "" : sessionStorage.getItem(chaveSessao) || "";
    return { "x-codariafood-rota": rota, ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  }
  async function carregar() {
    const r = await fetch("/api/estado", { headers: cabecalhos() });
    if (!r.ok) return;
    aplicar(await r.json());
  }
  function aplicar(dados: Estado) {
    setEstado(dados);
    setAreas(dados.areas);
    setConfig(dados.config);
    if (!item.categoria_id && dados.categorias[0]) setItem((atual: any) => ({ ...atual, categoria_id: dados.categorias[0].id }));
  }
  useEffect(() => { carregar(); }, []);
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!estado) return;
    const fonte = new EventSource(rota === "geral" ? "/api/eventos" : `/api/eventos?rota=${rota}&token=${encodeURIComponent(sessionStorage.getItem(chaveSessao) || "")}`);
    fonte.onmessage = (evento) => {
      const dados = JSON.parse(evento.data);
      if (dados.tipo === "pulso" || dados.tipo === "conectado") return;
      const atual = estadoRef.current;
      if (dados.tipo === "finalizar_pedido" && atual && atual.usuario.papel !== "cozinha") {
        const notificar = atual.config.notificar || "garcom_e_pdv";
        const paraMim = atual.usuario.papel === "garcom" ? notificar.includes("garcom") : notificar.includes("pdv");
        if (paraMim) {
          setAviso("Pedido pronto na cozinha");
          try {
            const ctx = new AudioContext();
            const osc = ctx.createOscillator();
            osc.frequency.value = 880;
            osc.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.35);
          } catch {}
          if ("Notification" in window && Notification.permission === "granted") new Notification("CodariaFood", { body: "Pedido pronto na cozinha" });
        }
      }
      if (dados.tipo === "criar_pedido" && atual?.usuario.papel === "cozinha") setAviso("Novo pedido na fila");
      carregar();
    };
    return () => fonte.close();
  }, [Boolean(estado)]);

  async function entrar() {
    setErro("");
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin, rota }) });
    const dados = await r.json();
    if (!r.ok) return setErro(dados.erro || "Não foi possível entrar");
    setPin("");
    if (rota !== "geral" && dados.token) sessionStorage.setItem(chaveSessao, dados.token);
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    carregar();
  }
  async function sair() {
    if (rota === "geral") await fetch("/api/login", { method: "DELETE" });
    else sessionStorage.removeItem(chaveSessao);
    setEstado(null);
    setMesaSelecionada(null);
    setPedidoSelecionado(null);
    setRascunho([]);
  }
  async function agir(corpo: any, mensagem: string) {
    setErro("");
    const r = await fetch("/api/acoes", { method: "POST", headers: { "Content-Type": "application/json", ...cabecalhos() }, body: JSON.stringify(corpo) });
    const dados = await r.json();
    if (!r.ok) { setErro(dados.erro || "Erro ao salvar"); return null; }
    aplicar(dados);
    setAviso(mensagem);
    return dados;
  }

  const papel = estado?.usuario.papel;
  useEffect(() => {
    if (!estado || papel === "garcom") return;
    function tecla(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement;
      if (alvo && ["INPUT", "SELECT", "TEXTAREA"].includes(alvo.tagName)) return;
      if (/^\d$/.test(e.key)) { setNumeroDigitado((n) => (n + e.key).slice(0, 6)); return; }
      if (e.key === "Backspace") { setNumeroDigitado((n) => n.slice(0, -1)); return; }
      if (e.key === "Escape") { setNumeroDigitado(""); return; }
      if (e.key !== "Enter" || !numeroDigitado) return;
      const numero = Number(numeroDigitado);
      setNumeroDigitado("");
      const atual = estadoRef.current;
      if (!atual) return;
      if (atual.usuario.papel === "cozinha") {
        const pedido = atual.pedidos.find((p: any) => p.id === numero);
        if (!pedido) { setErro(`Pedido ${numero} não está na fila`); return; }
        setPedidoSelecionado(numero);
        if (pedido.estado === "feito") agir({ acao: "iniciar_preparo", pedido_id: numero }, `Pedido ${numero} em preparo`);
        else if (pedido.estado === "preparo") agir({ acao: "finalizar_pedido", pedido_id: numero }, `Pedido ${numero} pronto`);
        else setAviso(`Pedido ${numero} já está pronto`);
      } else {
        const mesa = atual.mesas.find((m: any) => m.numero === numero);
        if (!mesa) { setErro(`Mesa ${numero} não existe`); return; }
        setMesaSelecionada(numero);
        setAba("operacao");
        if (mesa.estado === "livre") agir({ acao: "abrir_mesa", numero }, `Mesa ${numero} aberta`);
        else setAviso(`Mesa ${numero}: ${estadosMesa[mesa.estado]?.nome || mesa.estado}`);
      }
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [Boolean(estado), papel, numeroDigitado]);

  const modalGarcomAberto = papel === "garcom" && mesaSelecionada !== null;
  useEffect(() => {
    if (!modalGarcomAberto) return;
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") { setMesaSelecionada(null); setRascunho([]); setItemMontando(null); }
    }
    window.addEventListener("keydown", tecla);
    return () => { document.body.style.overflow = anterior; window.removeEventListener("keydown", tecla); };
  }, [modalGarcomAberto]);

  if (!estado) return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20, background: "radial-gradient(900px 500px at 50% -10%, rgba(167,139,250,.28), transparent), #0b1220" }}>
      <section className="cartao" style={{ width: "100%", maxWidth: 430 }}>
        <p style={{ color: "#a78bfa", fontWeight: 800, margin: 0, letterSpacing: 1 }}>{"<C/-"} CODARIAFOOD</p>
        <h1 style={{ fontSize: 40, margin: "10px 0" }}>Entrar com PIN{rota !== "geral" ? ` · /${rota}` : ""}</h1>
        <p style={{ color: "#9ca3af", lineHeight: 1.6 }}>Cada pessoa tem o próprio PIN. O sistema registra quem fez cada ação.</p>
        <label className="rotulo">Seu PIN</label>
        <input autoFocus inputMode="numeric" type="password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => e.key === "Enter" && entrar()} style={{ fontSize: 30, textAlign: "center", letterSpacing: 8 }} />
        {erro && <p style={{ color: "#fca5a5" }}>{erro}</p>}
        <button onClick={entrar} style={{ width: "100%", marginTop: 16, fontSize: 20, padding: 16 }}>Entrar</button>
        <p style={{ color: "#6b7280", fontSize: 13, lineHeight: 1.6 }}>Primeiro acesso: dono 1000, recepção 2000, cozinha 3000, garçom 1: 4001, garçom 2: 4002. Troque os PINs nas configurações do dono.</p>
      </section>
    </main>
  );

  const dono = papel === "dono";
  const cozinha = papel === "cozinha";
  const garcom = papel === "garcom";
  const minhasMesas = estado.mesas.filter((m: any) => m.aberta_por === estado.usuario.id && m.estado !== "livre");
  const mesasVisiveis = garcom ? minhasMesas : estado.mesas;
  const mesaAtual = estado.mesas.find((m: any) => m.numero === mesaSelecionada) || null;
  const pedidosDaMesa = mesaAtual ? estado.pedidos.filter((p: any) => p.mesa_numero === mesaAtual.numero && (!mesaAtual.aberta_em || p.feito_em >= mesaAtual.aberta_em)) : [];
  const totalMesa = mesaAtual?.checkout_total_centavos ?? pedidosDaMesa.reduce((s: number, p: any) => s + p.total_centavos, 0);
  const garcomPodeCheckout = estado.config.pagamento_modo === "mesa" && estado.config.fechamento_garcom === "sim";
  const fila = estado.pedidos.filter((p: any) => p.estado !== "entregue");
  const pedidoAtual = estado.pedidos.find((p: any) => p.id === pedidoSelecionado) || fila[0] || null;
  const totalRascunho = rascunho.reduce((s, l) => s + l.preco_centavos * l.quantidade, 0);

  function marcos(pedido: any) {
    const linhas: [string, string | null, string][] = [
      ["Pedido feito", pedido.feito_em, pedido.garcom_nome],
      ["Início do preparo", pedido.preparo_em, pedido.preparo_por_nome],
      ["Finalização", pedido.finalizado_em, pedido.finalizado_por_nome],
      ["Entrega", pedido.entregue_em, pedido.entregue_por_nome],
    ];
    return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 8, marginTop: 12 }}>
      {linhas.map(([nome, quando, quem]) => <div key={nome} style={{ background: "#1f2937", borderRadius: 12, padding: "10px 12px", opacity: quando ? 1 : .45 }}>
        <div style={{ fontSize: 12, color: "#9ca3af", fontWeight: 700 }}>{nome}</div>
        <div style={{ fontWeight: 800 }}>{hora(quando)}{quem ? ` · ${quem}` : ""}</div>
      </div>)}
    </div>;
  }
  function itensDoPedido(pedido: any, grande = false) {
    return <div style={{ display: "grid", gap: grande ? 18 : 10, marginTop: 12 }}>
      {pedido.itens.map((i: any) => <div key={i.id} style={{ background: "#1f2937", borderRadius: 14, padding: grande ? 20 : 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <strong style={{ fontSize: grande ? 34 : 18 }}>{i.quantidade}× {i.nome}</strong>
          {!grande && <span style={{ color: "#a78bfa", fontWeight: 800 }}>{reais(i.preco_centavos * i.quantidade)}</span>}
        </div>
        {lista(i.retiradas).map((r: string) => <div key={r} style={{ marginTop: grande ? 12 : 6, background: "rgba(239,68,68,.18)", color: "#fca5a5", border: "1px solid rgba(239,68,68,.5)", borderRadius: 10, padding: grande ? "12px 16px" : "6px 10px", fontSize: grande ? 30 : 15, fontWeight: 800 }}>SEM {r.toUpperCase()}</div>)}
        {lista(i.opcionais).map((o: string) => <div key={o} style={{ marginTop: grande ? 12 : 6, background: "rgba(52,211,153,.14)", color: "#6ee7b7", border: "1px solid rgba(52,211,153,.45)", borderRadius: 10, padding: grande ? "12px 16px" : "6px 10px", fontSize: grande ? 30 : 15, fontWeight: 800 }}>+ {o.toUpperCase()}</div>)}
        {i.observacao && <p style={{ color: "#fcd34d", fontWeight: 700, fontSize: grande ? 24 : 15, margin: "10px 0 0" }}>{i.observacao}</p>}
      </div>)}
    </div>;
  }
  function cartaoPedido(pedido: any, mostrarMesa = true) {
    const selo = estadosPedido[pedido.estado];
    const espera = minutos(pedido.feito_em, pedido.finalizado_em);
    return <article key={pedido.id} className="cartao" style={{ padding: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <strong style={{ fontSize: 20 }}>Pedido {pedido.id}{mostrarMesa ? ` · Mesa ${pedido.mesa_numero}` : ""}</strong>
        <span className="selo" style={{ color: selo.cor, background: selo.fundo }}>{selo.nome}</span>
      </div>
      <p style={{ color: "#9ca3af", margin: "8px 0 0" }}>Lançado por {pedido.garcom_nome} às {hora(pedido.feito_em)} · {espera} min{pedido.estado === "finalizado" ? ` · pronto há ${minutos(pedido.finalizado_em)} min` : ""} · <strong style={{ color: "#f3f4f6" }}>{reais(pedido.total_centavos)}</strong></p>
      {itensDoPedido(pedido)}
      {marcos(pedido)}
      {pedido.estado === "finalizado" && !cozinha && <button className="sucesso" style={{ marginTop: 14, fontSize: 17, padding: "14px 22px" }} onClick={() => agir({ acao: "entregar_pedido", pedido_id: pedido.id }, `Pedido ${pedido.id} entregue`)}>Entreguei na mesa</button>}
    </article>;
  }

  function montadorPedido() {
    if (!mesaAtual || mesaAtual.estado !== "aberta") return null;
    return <section className="cartao" style={{ marginTop: 16 }}>
      <h3 style={{ marginTop: 0, fontSize: 22 }}>Novo pedido · Mesa {mesaAtual.numero}</h3>
      {estado.categorias.map((cat: any) => <div key={cat.id} style={{ marginTop: 14 }}>
        <h4 style={{ color: "#9ca3af", margin: "0 0 8px" }}>{cat.nome}</h4>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(128px,1fr))", gap: 8 }}>
          {estado.itens.filter((i: any) => i.categoria_id === cat.id).map((i: any) => <button key={i.id} className="secundario" style={{ minHeight: 58, textAlign: "left", fontSize: 15, padding: "8px 10px" }} onClick={() => setItemMontando({ ...i, quantidade: 1, opcionaisEscolhidos: [], retiradasEscolhidas: [], observacao: "" })}>
            {i.nome}<br /><small style={{ color: "#a78bfa", fontWeight: 800 }}>{reais(i.preco_centavos)}</small>
          </button>)}
        </div>
      </div>)}
      {itemMontando && <div style={{ marginTop: 18, background: "#1f2937", borderRadius: 16, padding: 18 }}>
        <strong style={{ fontSize: 24 }}>{itemMontando.nome}</strong>
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 14 }}>
          <button className="secundario" style={{ fontSize: 22, padding: "10px 20px" }} onClick={() => setItemMontando({ ...itemMontando, quantidade: Math.max(1, itemMontando.quantidade - 1) })}>−</button>
          <strong style={{ fontSize: 26, minWidth: 44, textAlign: "center" }}>{itemMontando.quantidade}</strong>
          <button className="secundario" style={{ fontSize: 22, padding: "10px 20px" }} onClick={() => setItemMontando({ ...itemMontando, quantidade: Math.min(99, itemMontando.quantidade + 1) })}>+</button>
        </div>
        {lista(itemMontando.retiradas).length > 0 && <><p style={{ color: "#fca5a5", fontWeight: 800 }}>Tirar:</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>{lista(itemMontando.retiradas).map((r: string) => {
            const ativo = itemMontando.retiradasEscolhidas.includes(r);
            return <button key={r} className={ativo ? "perigo" : "secundario"} style={{ fontSize: 18, padding: "14px 20px" }} onClick={() => setItemMontando({ ...itemMontando, retiradasEscolhidas: ativo ? itemMontando.retiradasEscolhidas.filter((x: string) => x !== r) : [...itemMontando.retiradasEscolhidas, r] })}>SEM {r.toUpperCase()}</button>;
          })}</div></>}
        {lista(itemMontando.opcionais).length > 0 && <><p style={{ color: "#6ee7b7", fontWeight: 800 }}>Adicionar:</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>{lista(itemMontando.opcionais).map((o: string) => {
            const ativo = itemMontando.opcionaisEscolhidos.includes(o);
            return <button key={o} className={ativo ? "sucesso" : "secundario"} style={{ fontSize: 18, padding: "14px 20px" }} onClick={() => setItemMontando({ ...itemMontando, opcionaisEscolhidos: ativo ? itemMontando.opcionaisEscolhidos.filter((x: string) => x !== o) : [...itemMontando.opcionaisEscolhidos, o] })}>+ {o}</button>;
          })}</div></>}
        <label className="rotulo">Observação</label>
        <input value={itemMontando.observacao} onChange={(e) => setItemMontando({ ...itemMontando, observacao: e.target.value })} placeholder="Ex.: ponto da carne, sem sal" />
        <div style={{ display: "flex", gap: 10, marginTop: 16, flexWrap: "wrap" }}>
          <button style={{ fontSize: 18, padding: "14px 24px" }} onClick={() => { setRascunho([...rascunho, { item_id: itemMontando.id, nome: itemMontando.nome, preco_centavos: itemMontando.preco_centavos, quantidade: itemMontando.quantidade, opcionais: itemMontando.opcionaisEscolhidos, retiradas: itemMontando.retiradasEscolhidas, observacao: itemMontando.observacao }]); setItemMontando(null); }}>Adicionar ao pedido</button>
          <button className="secundario" onClick={() => setItemMontando(null)}>Cancelar</button>
        </div>
      </div>}
      {rascunho.length > 0 && <div style={{ marginTop: 18 }}>
        <h4 style={{ margin: "0 0 10px" }}>Pedido ainda não confirmado</h4>
        <div style={{ display: "grid", gap: 8 }}>
          {rascunho.map((l, indice) => <div key={indice} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", background: "#1f2937", borderRadius: 12, padding: "10px 14px", flexWrap: "wrap" }}>
            <span><strong>{l.quantidade}× {l.nome}</strong>{l.retiradas.map((r: string) => <span key={r} style={{ color: "#fca5a5", fontWeight: 800 }}> · SEM {r.toUpperCase()}</span>)}{l.opcionais.map((o: string) => <span key={o} style={{ color: "#6ee7b7", fontWeight: 700 }}> · + {o}</span>)}{l.observacao ? <span style={{ color: "#fcd34d" }}> · {l.observacao}</span> : null}</span>
            <span style={{ display: "flex", gap: 10, alignItems: "center" }}><strong>{reais(l.preco_centavos * l.quantidade)}</strong>
            <button className="perigo" onClick={() => setRascunho(rascunho.filter((_, i) => i !== indice))}>Excluir</button></span>
          </div>)}
        </div>
        <button className="sucesso" style={{ marginTop: 16, fontSize: 20, padding: "16px 28px", width: "100%" }} onClick={async () => {
          const dados = await agir({ acao: "criar_pedido", numero: mesaAtual.numero, itens: rascunho }, `Pedido da mesa ${mesaAtual.numero} enviado para a cozinha`);
          if (dados) setRascunho([]);
        }}>Confirmar pedido · {reais(totalRascunho)}</button>
      </div>}
    </section>;
  }

  function fecharModalGarcom() {
    setMesaSelecionada(null);
    setRascunho([]);
    setItemMontando(null);
  }
  function modalMesaGarcom() {
    if (!garcom || !mesaAtual || mesaAtual.estado === "livre") return null;
    const categoriaAtual = estado.categorias.find((c: any) => c.id === categoriaSelecionada) || estado.categorias[0];
    const itensCategoria = categoriaAtual ? estado.itens.filter((i: any) => i.categoria_id === categoriaAtual.id) : [];
    return <div className="modal-fundo" role="dialog" aria-modal="true" aria-label={`Mesa ${mesaAtual.numero}`} onClick={fecharModalGarcom}>
      <section className="modal-garcom" onClick={(e) => e.stopPropagation()}>
        <header className="modal-cabecalho">
          <div>
            <strong style={{ fontSize: 26 }}>Mesa {mesaAtual.numero}</strong>
            <span style={{ color: "#9ca3af", marginLeft: 8 }}>{mesaAtual.area}</span>
            <div style={{ color: "#a78bfa", fontWeight: 800 }}>{mesaAtual.estado === "aberta" ? "Total da mesa" : "Total do checkout"}: {reais(totalMesa)}</div>
            <span className="selo" style={{ color: estadosMesa[mesaAtual.estado].cor, background: estadosMesa[mesaAtual.estado].fundo, marginTop: 6 }}>{estadosMesa[mesaAtual.estado].nome}</span>
          </div>
          <button className="secundario modal-fechar" aria-label="Fechar" onClick={fecharModalGarcom}>✕</button>
        </header>
        {pedidosDaMesa.length > 0 && <div className="modal-pedidos">
          {pedidosDaMesa.map((p: any) => <div key={p.id} className="modal-pedido-linha">
            <span><strong>Pedido {p.id}</strong> · {estadosPedido[p.estado].nome} · {reais(p.total_centavos)}</span>
            {p.estado === "finalizado" && <button className="sucesso" onClick={() => agir({ acao: "entregar_pedido", pedido_id: p.id }, `Pedido ${p.id} entregue`)}>Entreguei</button>}
          </div>)}
        </div>}
        {mesaAtual.estado === "checkout" && <div className="modal-pedidos" style={{ color: "#fdba74", fontWeight: 800, fontSize: 19 }}>Checkout feito por {mesaAtual.checkout_por_nome} às {hora(mesaAtual.checkout_em)}. Leve a comanda ou o dinheiro ao caixa para confirmar.</div>}
        {mesaAtual.estado === "limpeza" && <div className="modal-pedidos" style={{ color: "#fde68a", fontWeight: 800, fontSize: 19 }}>Checkout confirmado{mesaAtual.checkout_confirmado_por_nome ? ` por ${mesaAtual.checkout_confirmado_por_nome}` : ""} às {hora(mesaAtual.checkout_confirmado_em)}. Mesa aguardando limpeza.</div>}
        {mesaAtual.estado === "aberta" && !itemMontando && <>
          <nav className="modal-categorias">
            {estado.categorias.map((cat: any) => <button key={cat.id} className={categoriaAtual?.id === cat.id ? "" : "secundario"} onClick={() => setCategoriaSelecionada(cat.id)}>{cat.nome}</button>)}
          </nav>
          <div className="modal-itens">
            {itensCategoria.map((i: any) => <button key={i.id} className="secundario modal-item" onClick={() => setItemMontando({ ...i, quantidade: 1, opcionaisEscolhidos: [], retiradasEscolhidas: [], observacao: "" })}>
              <span>{i.nome}</span>
              <small>{reais(i.preco_centavos)}</small>
            </button>)}
            {itensCategoria.length === 0 && <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum item nesta categoria.</p>}
          </div>
        </>}
        {mesaAtual.estado === "aberta" && itemMontando && <div className="modal-montando">
          <div className="modal-montando-topo">
            <strong style={{ fontSize: 23 }}>{itemMontando.nome}</strong>
            <div className="modal-quantidade">
              <button className="secundario" aria-label="Diminuir" onClick={() => setItemMontando({ ...itemMontando, quantidade: Math.max(1, itemMontando.quantidade - 1) })}>−</button>
              <strong>{itemMontando.quantidade}</strong>
              <button className="secundario" aria-label="Aumentar" onClick={() => setItemMontando({ ...itemMontando, quantidade: Math.min(99, itemMontando.quantidade + 1) })}>+</button>
            </div>
          </div>
          {lista(itemMontando.retiradas).length > 0 && <div className="modal-opcoes">
            {lista(itemMontando.retiradas).map((r: string) => {
              const ativo = itemMontando.retiradasEscolhidas.includes(r);
              return <button key={r} className={ativo ? "perigo" : "secundario"} onClick={() => setItemMontando({ ...itemMontando, retiradasEscolhidas: ativo ? itemMontando.retiradasEscolhidas.filter((x: string) => x !== r) : [...itemMontando.retiradasEscolhidas, r] })}>SEM {r.toUpperCase()}</button>;
            })}
          </div>}
          {lista(itemMontando.opcionais).length > 0 && <div className="modal-opcoes">
            {lista(itemMontando.opcionais).map((o: string) => {
              const ativo = itemMontando.opcionaisEscolhidos.includes(o);
              return <button key={o} className={ativo ? "sucesso" : "secundario"} onClick={() => setItemMontando({ ...itemMontando, opcionaisEscolhidos: ativo ? itemMontando.opcionaisEscolhidos.filter((x: string) => x !== o) : [...itemMontando.opcionaisEscolhidos, o] })}>+ {o}</button>;
            })}
          </div>}
          <input value={itemMontando.observacao} onChange={(e) => setItemMontando({ ...itemMontando, observacao: e.target.value })} placeholder="Observação, se precisar" />
          <div className="modal-montando-acoes">
            <button onClick={() => { setRascunho([...rascunho, { item_id: itemMontando.id, nome: itemMontando.nome, preco_centavos: itemMontando.preco_centavos, quantidade: itemMontando.quantidade, opcionais: itemMontando.opcionaisEscolhidos, retiradas: itemMontando.retiradasEscolhidas, observacao: itemMontando.observacao }]); setItemMontando(null); }}>Adicionar ao pedido</button>
            <button className="secundario" onClick={() => setItemMontando(null)}>Voltar</button>
          </div>
        </div>}
        {mesaAtual.estado === "aberta" && rascunho.length > 0 && <div className="modal-rascunho">
          {rascunho.map((l, indice) => <div key={indice} className="modal-rascunho-linha">
            <span><strong>{l.quantidade}× {l.nome}</strong>{l.retiradas.map((r: string) => <span key={r} style={{ color: "#fca5a5", fontWeight: 800 }}> · SEM {r.toUpperCase()}</span>)}{l.opcionais.map((o: string) => <span key={o} style={{ color: "#6ee7b7", fontWeight: 700 }}> · + {o}</span>)}</span>
            <span className="modal-rascunho-valor"><strong>{reais(l.preco_centavos * l.quantidade)}</strong><button className="perigo" aria-label={`Excluir ${l.nome}`} onClick={() => setRascunho(rascunho.filter((_, i) => i !== indice))}>✕</button></span>
          </div>)}
        </div>}
        <footer className="modal-rodape">
          {mesaAtual.estado === "aberta" && <>
            <button className="sucesso modal-confirmar" disabled={rascunho.length === 0} onClick={async () => {
              const dados = await agir({ acao: "criar_pedido", numero: mesaAtual.numero, itens: rascunho }, `Pedido da mesa ${mesaAtual.numero} enviado para a cozinha`);
              if (dados) fecharModalGarcom();
            }}>Confirmar pedido{rascunho.length > 0 ? ` · ${reais(totalRascunho)}` : ""}</button>
            {garcomPodeCheckout ? <button className="secundario" onClick={async () => { const dados = await agir({ acao: "checkout_mesa", numero: mesaAtual.numero }, `Checkout da mesa ${mesaAtual.numero} aguardando o caixa`); if (dados) fecharModalGarcom(); }}>Checkout</button> : <span style={{ color: "#9ca3af", fontWeight: 700, alignSelf: "center" }}>Checkout no caixa</span>}
          </>}
          {mesaAtual.estado === "checkout" && <span style={{ color: "#fdba74", fontWeight: 800, fontSize: 18, alignSelf: "center" }}>Aguardando confirmação do caixa</span>}
          {mesaAtual.estado === "limpeza" && <button className="sucesso modal-confirmar" onClick={async () => { const dados = await agir({ acao: "liberar_mesa", numero: mesaAtual.numero }, `Mesa ${mesaAtual.numero} limpa e liberada`); if (dados) fecharModalGarcom(); }}>Mesa limpa / Liberar</button>}
        </footer>
      </section>
    </div>;
  }

  return (
    <main style={{ maxWidth: cozinha ? "100%" : 1280, margin: "0 auto", padding: cozinha ? 16 : 20 }}>
      <header style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
        <div>
          <p style={{ color: "#a78bfa", fontWeight: 800, margin: 0, letterSpacing: 1 }}>{"<C/-"} CODARIAFOOD</p>
          <h1 style={{ margin: "6px 0" }}>{estado.usuario.nome} · {papeis[papel]}</h1>
          <p style={{ color: "#9ca3af", margin: 0 }}>{cozinha ? "Fila de pedidos da cozinha." : garcom ? "Suas mesas abertas, sem poluição." : "PDV do caixa · digite o número da mesa e Enter."}</p>
        </div>
        <button className="secundario" onClick={sair}>Sair</button>
      </header>
      {erro && <p className="cartao" style={{ color: "#fca5a5", borderColor: "rgba(239,68,68,.5)", marginTop: 16 }}>{erro}</p>}
      {aviso && <p className="cartao" style={{ color: "#c4b5fd", marginTop: 16 }}>{aviso}</p>}
      {numeroDigitado && <div style={{ position: "fixed", inset: 0, background: "rgba(3,7,18,.72)", display: "grid", placeItems: "center", zIndex: 50, pointerEvents: "none" }}>
        <div className="cartao" style={{ textAlign: "center", padding: "34px 54px" }}>
          <div style={{ color: "#9ca3af", fontWeight: 700 }}>{cozinha ? "Pedido" : "Mesa"}</div>
          <div style={{ fontSize: 96, fontWeight: 800, lineHeight: 1.1 }}>{numeroDigitado}</div>
          <div style={{ color: "#9ca3af" }}>Enter para abrir · Esc para cancelar</div>
        </div>
      </div>}

      {cozinha ? <div className="cozinha-grade">
        <section className="cartao" style={{ minHeight: "70dvh" }}>
          <h2 style={{ marginTop: 0, fontSize: 30 }}>Em preparação</h2>
          {(() => {
            const emPreparo = fila.filter((p: any) => p.estado === "preparo");
            const cartoes = pedidoAtual && pedidoAtual.estado !== "preparo" ? [pedidoAtual, ...emPreparo] : emPreparo;
            if (cartoes.length === 0) return <>
              <p style={{ color: "#9ca3af", fontSize: 20 }}>Nenhum pedido em preparação. Quando um pedido chegar, ele aparece aqui em destaque. Digite o número e Enter para iniciar o preparo.</p>
            </>;
            return <div className="cozinha-preparo-grade">
              {cartoes.map((pedido: any) => {
                const selecionado = pedidoAtual?.id === pedido.id;
                return <article key={pedido.id} onClick={() => setPedidoSelecionado(pedido.id)} className={selecionado ? "cozinha-cartao cozinha-cartao-destaque" : "cozinha-cartao"}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
                    <h3 style={{ margin: 0, fontSize: selecionado ? 52 : 34 }}>Pedido {pedido.id}</h3>
                    <span className="selo" style={{ color: estadosPedido[pedido.estado].cor, background: estadosPedido[pedido.estado].fundo, fontSize: selecionado ? 18 : 14, padding: selecionado ? "10px 18px" : "6px 12px" }}>{estadosPedido[pedido.estado].nome} · {minutos(pedido.feito_em)} min</span>
                  </div>
                  {itensDoPedido(pedido, selecionado)}
                  {selecionado && marcos(pedido)}
                  <div style={{ display: "flex", gap: 12, marginTop: 20, flexWrap: "wrap" }}>
                    {pedido.estado === "feito" && <button style={{ fontSize: 24, padding: "20px 40px" }} onClick={(e) => { e.stopPropagation(); agir({ acao: "iniciar_preparo", pedido_id: pedido.id }, `Pedido ${pedido.id} em preparo`); }}>Iniciar preparo</button>}
                    {pedido.estado === "preparo" && <button className="sucesso" style={{ fontSize: selecionado ? 24 : 20, padding: selecionado ? "20px 40px" : "16px 28px" }} onClick={(e) => { e.stopPropagation(); agir({ acao: "finalizar_pedido", pedido_id: pedido.id }, `Pedido ${pedido.id} pronto`); }}>Finalizar pedido</button>}
                    {pedido.estado === "finalizado" && <p style={{ color: "#6ee7b7", fontWeight: 800, fontSize: 22, margin: 0 }}>Pronto, aguardando entrega.</p>}
                  </div>
                </article>;
              })}
            </div>;
          })()}
        </section>
        <aside className="cartao">
          <h2 style={{ marginTop: 0, fontSize: 24 }}>Aguardando preparo</h2>
          <p style={{ color: "#9ca3af", marginTop: 0 }}>Digite o número e Enter para iniciar. Digite de novo para finalizar.</p>
          <div className="cozinha-fila">
            {fila.filter((p: any) => p.estado === "feito").map((p: any) => {
              const espera = minutos(p.feito_em) || 0;
              return <button key={p.id} className="secundario" onClick={() => setPedidoSelecionado(p.id)} style={{ minHeight: 96, textAlign: "left", borderColor: pedidoAtual?.id === p.id ? "#a78bfa" : espera >= 20 ? "rgba(239,68,68,.7)" : espera >= 10 ? "rgba(251,191,36,.7)" : undefined, borderWidth: 2 }}>
                <span style={{ fontSize: 28, fontWeight: 800 }}>Pedido {p.id}</span><br />
                <small style={{ color: espera >= 20 ? "#fca5a5" : "#9ca3af", fontWeight: 700, fontSize: 15 }}>{espera} min de espera · {p.itens.reduce((soma: number, i: any) => soma + i.quantidade, 0)} item(ns)</small>
              </button>;
            })}
            {fila.filter((p: any) => p.estado === "feito").length === 0 && <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum pedido aguardando.</p>}
          </div>
          {fila.some((p: any) => p.estado !== "feito") && <>
            <h3 style={{ color: "#9ca3af", margin: "20px 0 10px" }}>Em preparo / prontos</h3>
            <div className="cozinha-fila">
              {fila.filter((p: any) => p.estado !== "feito").map((p: any) => <button key={p.id} className="secundario" onClick={() => setPedidoSelecionado(p.id)} style={{ minHeight: 72, textAlign: "left", borderColor: pedidoAtual?.id === p.id ? "#a78bfa" : undefined, borderWidth: 2 }}>
                <span style={{ fontSize: 22, fontWeight: 800 }}>Pedido {p.id}</span><br />
                <span className="selo" style={{ color: estadosPedido[p.estado].cor, background: estadosPedido[p.estado].fundo }}>{estadosPedido[p.estado].nome}</span>
              </button>)}
            </div>
          </>}
        </aside>
      </div> : <>
        <nav style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap" }}>
          {[["operacao", garcom ? "Minhas mesas" : "Mesas e pedidos"], ["cardapio", "Cardápio"], ...(dono ? [["config", "Configurações"]] : [])].map(([valor, nome]) => <button key={valor} className={aba === valor ? "" : "secundario"} onClick={() => setAba(valor)}>{nome}</button>)}
        </nav>

        {aba === "operacao" && <>
          {fila.some((p: any) => p.estado === "finalizado") && <section className="cartao" style={{ marginTop: 20, borderColor: "rgba(52,211,153,.55)" }}>
            <h2 style={{ marginTop: 0, color: "#6ee7b7" }}>Pedidos prontos para entregar</h2>
            <div style={{ display: "grid", gap: 12 }}>{fila.filter((p: any) => p.estado === "finalizado").map((p: any) => cartaoPedido(p))}</div>
          </section>}
          <section className="cartao" style={{ marginTop: 20 }}>
            <h2 style={{ marginTop: 0 }}>{garcom ? "Minhas mesas" : "Mesas"}</h2>
            {garcom && <p style={{ color: "#9ca3af" }}>Na correria, aqui aparecem só as mesas do seu login, incluindo checkout e aguardando limpeza.</p>}
            {mesasVisiveis.length === 0 && <p>Nenhuma mesa aberta no seu login.</p>}
            {estado.areas.map((area: any) => {
              const mesas = mesasVisiveis.filter((m: any) => m.area_id === area.id);
              if (!mesas.length) return null;
              return <div key={area.id} style={{ marginTop: 18 }}>
                <h3 style={{ color: "#9ca3af" }}>{area.nome}</h3>
                <div style={{ display: "grid", gridTemplateColumns: garcom ? "repeat(auto-fill,minmax(132px,1fr))" : "repeat(auto-fill,minmax(92px,1fr))", gap: garcom ? 10 : 8 }}>
                  {mesas.map((mesa: any) => <button key={mesa.id} className={mesa.estado === "livre" ? "secundario" : ""} onClick={() => { setMesaSelecionada(mesa.numero); setRascunho([]); setItemMontando(null); }} style={{ minHeight: garcom ? 104 : 68, fontSize: garcom ? 19 : 16, padding: garcom ? undefined : "8px 6px", background: mesa.estado === "limpeza" ? "rgba(245,158,11,.32)" : mesa.estado === "checkout" ? "rgba(249,115,22,.28)" : undefined, color: mesa.estado === "limpeza" ? "#fde68a" : mesa.estado === "checkout" ? "#fdba74" : undefined, border: mesaSelecionada === mesa.numero ? "3px solid #f3f4f6" : mesa.estado === "limpeza" ? "2px solid #f59e0b" : mesa.estado === "checkout" ? "2px solid #f97316" : undefined }}>
                    Mesa {mesa.numero}<br />
                    <small>{mesa.estado === "livre" ? "Livre" : mesa.estado === "aberta" ? `${mesa.aberta_por_nome || "Aberta"} · ${reais(mesa.total_centavos || 0)}` : `${estadosMesa[mesa.estado].nome} · ${reais(mesa.total_centavos || 0)}`}</small>
                    {mesa.pedidos_prontos > 0 && <><br /><small style={{ fontWeight: 800 }}>● {mesa.pedidos_prontos} pronto(s)</small></>}
                  </button>)}
                </div>
              </div>;
            })}
            {garcom && <details style={{ marginTop: 22 }}>
              <summary style={{ cursor: "pointer", fontSize: 21, fontWeight: 800, color: "#a78bfa" }}>Abrir mesa</summary>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(132px,1fr))", gap: 10, marginTop: 14 }}>
                {estado.mesas.filter((m: any) => m.estado === "livre").map((mesa: any) => <button key={mesa.id} className="secundario" onClick={async () => { const dados = await agir({ acao: "abrir_mesa", numero: mesa.numero }, `Mesa ${mesa.numero} aberta no seu login`); if (dados) setMesaSelecionada(mesa.numero); }} style={{ minHeight: 104, fontSize: 19 }}>Mesa {mesa.numero}<br /><small>{mesa.area}</small></button>)}
              </div>
            </details>}
          </section>

          {mesaAtual && !garcom && <section className="cartao" style={{ marginTop: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              <h2 style={{ margin: 0, fontSize: 30 }}>Mesa {mesaAtual.numero} · {mesaAtual.area}</h2>
              <span className="selo" style={{ color: estadosMesa[mesaAtual.estado].cor, background: estadosMesa[mesaAtual.estado].fundo, fontSize: 14, padding: "7px 14px" }}>{mesaAtual.estado === "livre" ? "Livre" : mesaAtual.estado === "aberta" ? `Aberta por ${mesaAtual.aberta_por_nome || ""} às ${hora(mesaAtual.aberta_em)}` : estadosMesa[mesaAtual.estado].nome}</span>
            </div>
            {mesaAtual.estado === "livre" ? <button style={{ marginTop: 18, fontSize: 19, padding: "16px 28px" }} onClick={() => agir({ acao: "abrir_mesa", numero: mesaAtual.numero }, `Mesa ${mesaAtual.numero} aberta`)}>Abrir mesa {mesaAtual.numero}</button> : <>
              <p style={{ fontSize: 22 }}>{mesaAtual.estado === "aberta" ? "Total da mesa" : "Total do checkout"}: <strong style={{ color: "#a78bfa" }}>{reais(totalMesa)}</strong></p>
              {mesaAtual.checkout_em && <p style={{ color: "#fdba74", fontWeight: 700 }}>Checkout por {mesaAtual.checkout_por_nome} às {hora(mesaAtual.checkout_em)}{mesaAtual.checkout_confirmado_em ? ` · confirmado por ${mesaAtual.checkout_confirmado_por_nome} às ${hora(mesaAtual.checkout_confirmado_em)}` : " · aguardando confirmação do caixa"}</p>}
              {mesaAtual.estado === "limpeza" && <p style={{ color: "#fde68a", fontWeight: 800, fontSize: 19 }}>Aguardando limpeza. Só libera depois de limpar.</p>}
              {pedidosDaMesa.length === 0 && <p style={{ color: "#9ca3af" }}>Nenhum pedido lançado nesta mesa ainda.</p>}
              <div style={{ display: "grid", gap: 12 }}>{pedidosDaMesa.map((p: any) => cartaoPedido(p, false))}</div>
              {montadorPedido()}
              {mesaAtual.estado === "aberta" && <button style={{ marginTop: 18, fontSize: 19, padding: "16px 32px" }} onClick={() => agir({ acao: "checkout_mesa", numero: mesaAtual.numero }, `Checkout da mesa ${mesaAtual.numero} feito; aguardando limpeza`)}>Checkout</button>}
              {mesaAtual.estado === "checkout" && <button className="sucesso" style={{ marginTop: 18, fontSize: 19, padding: "16px 32px" }} onClick={() => agir({ acao: "confirmar_checkout", numero: mesaAtual.numero }, `Checkout da mesa ${mesaAtual.numero} confirmado; aguardando limpeza`)}>Confirmar checkout</button>}
              {mesaAtual.estado === "limpeza" && <button className="sucesso" style={{ marginTop: 18, fontSize: 19, padding: "16px 32px" }} onClick={async () => { const dados = await agir({ acao: "liberar_mesa", numero: mesaAtual.numero }, `Mesa ${mesaAtual.numero} limpa e liberada`); if (dados) setMesaSelecionada(null); }}>Mesa limpa / Liberar</button>}
            </>}
          </section>}
        </>}

        {aba === "cardapio" && <section className="cartao" style={{ marginTop: 20 }}>
          <h2 style={{ marginTop: 0 }}>Cardápio</h2>
          {estado.categorias.map((cat: any) => <div key={cat.id}>
            <h3 style={{ color: "#9ca3af" }}>{cat.nome}</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 10 }}>
              {estado.itens.filter((i: any) => i.categoria_id === cat.id).map((i: any) => <article key={i.id} style={{ background: "#1f2937", borderRadius: 16, padding: 16, minHeight: 132 }}>
                <strong style={{ fontSize: 19 }}>{i.nome}</strong>
                <p style={{ color: "#a78bfa", fontWeight: 800 }}>{reais(i.preco_centavos)}</p>
                {i.opcionais && <p style={{ color: "#9ca3af" }}>Adicionais: {i.opcionais}</p>}
                {i.retiradas && <p style={{ color: "#fca5a5", fontWeight: 700 }}>Pode tirar: {i.retiradas}</p>}
                {dono && <div style={{ display: "flex", gap: 8 }}>
                  <button className="secundario" onClick={() => { setItem({ id: i.id, categoria_id: i.categoria_id, nome: i.nome, preco: (i.preco_centavos / 100).toFixed(2).replace(".", ","), opcionais: i.opcionais, retiradas: i.retiradas }); setAba("config"); }}>Editar</button>
                  <button className="perigo" onClick={() => agir({ acao: "excluir_item", id: i.id }, "Item retirado do cardápio")}>Excluir</button>
                </div>}
              </article>)}
            </div>
          </div>)}
        </section>}

        {aba === "config" && dono && <>
          <section className="cartao" style={{ marginTop: 20 }}>
            <h2 style={{ marginTop: 0 }}>Mesas internas e externas</h2>
            <p style={{ color: "#9ca3af" }}>Defina a numeração de cada área. Exemplo: internas de 1 a 20 e externas de 21 a 35.</p>
            {areas.map((area: any, indice: number) => <div key={area.id} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, alignItems: "end", marginTop: 14 }}>
              <label>Nome da área<input value={area.nome} onChange={(e) => setAreas(areas.map((a, i) => i === indice ? { ...a, nome: e.target.value } : a))} /></label>
              <label>Primeiro número<input inputMode="numeric" value={area.numero_inicial} onChange={(e) => setAreas(areas.map((a, i) => i === indice ? { ...a, numero_inicial: e.target.value } : a))} /></label>
              <label>Quantidade de mesas<input inputMode="numeric" value={area.quantidade} onChange={(e) => setAreas(areas.map((a, i) => i === indice ? { ...a, quantidade: e.target.value } : a))} /></label>
              <button onClick={() => agir({ acao: "salvar_area", ...area }, `Área ${area.nome} atualizada`)}>Salvar área</button>
            </div>)}
          </section>
          <section className="cartao" style={{ marginTop: 20 }}>
            <h2 style={{ marginTop: 0 }}>{item.id ? "Editar item" : "Novo item do cardápio"}</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
              <label>Categoria<select value={item.categoria_id} onChange={(e) => setItem({ ...item, categoria_id: e.target.value })}>{estado.categorias.map((c: any) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
              <label>Nome<input value={item.nome} onChange={(e) => setItem({ ...item, nome: e.target.value })} /></label>
              <label>Preço em reais<input inputMode="decimal" placeholder="28,00" value={item.preco} onChange={(e) => setItem({ ...item, preco: e.target.value })} /></label>
              <label>Adicionais separados por vírgula<input value={item.opcionais} onChange={(e) => setItem({ ...item, opcionais: e.target.value })} /></label>
              <label>Ingredientes que pode tirar<input value={item.retiradas} onChange={(e) => setItem({ ...item, retiradas: e.target.value })} /></label>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 16, flexWrap: "wrap" }}>
              <button onClick={() => agir({ acao: "salvar_item", id: item.id, categoria_id: Number(item.categoria_id), nome: item.nome, preco_centavos: Math.round(Number(String(item.preco).replace(",", ".")) * 100), opcionais: item.opcionais, retiradas: item.retiradas }, "Item salvo no cardápio")}>Salvar item</button>
              <button className="secundario" onClick={() => setItem({ id: 0, categoria_id: estado.categorias[0]?.id || "", nome: "", preco: "", opcionais: "", retiradas: "" })}>Limpar</button>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 22, flexWrap: "wrap" }}>
              <input placeholder="Nova categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} style={{ maxWidth: 320 }} />
              <button className="secundario" onClick={() => { agir({ acao: "salvar_categoria", nome: categoria }, "Categoria criada"); setCategoria(""); }}>Criar categoria</button>
            </div>
          </section>
          <section className="cartao" style={{ marginTop: 20 }}>
            <h2 style={{ marginTop: 0 }}>Como o restaurante trabalha</h2>
            <label className="rotulo">Onde o cliente paga?</label>
            <select value={config.pagamento_modo} onChange={(e) => setConfig({ ...config, pagamento_modo: e.target.value })}>
              <option value="caixa">Cliente paga no caixa e o caixa fecha a mesa</option>
              <option value="mesa">Cliente pode pagar na mesa com o garçom</option>
            </select>
            <label className="rotulo">Garçom pode fechar a mesa depois de receber?</label>
            <select value={config.fechamento_garcom} onChange={(e) => setConfig({ ...config, fechamento_garcom: e.target.value })}>
              <option value="nao">Não, só o caixa fecha</option>
              <option value="sim">Sim, e o caixa confirma quando receber a comanda ou o dinheiro</option>
            </select>
            <label className="rotulo">Como divide a porcentagem dos garçons?</label>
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
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
              <label>Porcentagem<input inputMode="numeric" value={config.repasse_percentual} onChange={(e) => setConfig({ ...config, repasse_percentual: e.target.value })} /></label>
              <label>Espera para o mesmo garçom abrir outra mesa, em minutos<input inputMode="numeric" value={config.cooldown_minutos} onChange={(e) => setConfig({ ...config, cooldown_minutos: e.target.value })} /></label>
              <label>Máximo de mesas abertas por garçom<input inputMode="numeric" value={config.cooldown_teto_mesas} onChange={(e) => setConfig({ ...config, cooldown_teto_mesas: e.target.value })} /></label>
            </div>
            <label className="rotulo">Avisar quem quando o pedido ficar pronto?</label>
            <select value={config.notificar} onChange={(e) => setConfig({ ...config, notificar: e.target.value })}>
              <option value="garcom_e_pdv">Garçom e caixa</option>
              <option value="garcom">Só o garçom</option>
              <option value="pdv">Só o caixa</option>
            </select>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 12 }}>
              <label>Imprimir pedidos quando não houver tela na cozinha?<select value={config.impressora_pedidos} onChange={(e) => setConfig({ ...config, impressora_pedidos: e.target.value })}><option value="nao">Não</option><option value="sim">Sim</option></select></label>
              <label>Imprimir prestação no fechamento?<select value={config.impressora_fechamento} onChange={(e) => setConfig({ ...config, impressora_fechamento: e.target.value })}><option value="sim">Sim</option><option value="nao">Não</option></select></label>
            </div>
            <button style={{ marginTop: 18 }} onClick={() => agir({ acao: "salvar_config", config }, "Configurações salvas")}>Salvar configurações</button>
          </section>
          <section className="cartao" style={{ marginTop: 20 }}>
            <h2 style={{ marginTop: 0 }}>Pessoas e PINs</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 }}>
              {estado.usuarios.map((u: any) => <button key={u.id} className="secundario" onClick={() => setPessoa({ id: u.id, nome: u.nome, papel: u.papel, pin: "", ativo: Boolean(u.ativo) })} style={{ textAlign: "left", minHeight: 76 }}>{u.nome}<br /><small>{papeis[u.papel]} · {u.ativo ? "ativo" : "desativado"}</small></button>)}
            </div>
            <h3>{pessoa.id ? "Editar pessoa" : "Nova pessoa"}</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
              <label>Nome<input value={pessoa.nome} onChange={(e) => setPessoa({ ...pessoa, nome: e.target.value })} /></label>
              <label>Função<select value={pessoa.papel} onChange={(e) => setPessoa({ ...pessoa, papel: e.target.value })}>{Object.entries(papeis).map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}</select></label>
              <label>{pessoa.id ? "Novo PIN, se quiser trocar" : "PIN"}<input inputMode="numeric" type="password" value={pessoa.pin} onChange={(e) => setPessoa({ ...pessoa, pin: e.target.value.replace(/\D/g, "") })} /></label>
              <label>Situação<select value={pessoa.ativo ? "sim" : "nao"} onChange={(e) => setPessoa({ ...pessoa, ativo: e.target.value === "sim" })}><option value="sim">Ativo</option><option value="nao">Desativado</option></select></label>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button onClick={() => agir({ acao: "salvar_usuario", ...pessoa }, "Pessoa salva")}>Salvar pessoa</button>
              <button className="secundario" onClick={() => setPessoa({ id: 0, nome: "", papel: "garcom", pin: "", ativo: true })}>Nova pessoa</button>
            </div>
          </section>
        </>}
      </>}
      {modalMesaGarcom()}
      <p style={{ color: "#4b5563", fontSize: 13, marginTop: 28 }}>CodariaFood · servidor local do caixa · {new Date(agora).toLocaleTimeString("pt-BR")}</p>
    </main>
  );
}
