"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const reais = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const lista = (valor: string) => String(valor || "").split(",").map((x) => x.trim()).filter(Boolean);
const CHAVE_TOKEN = "codariafood_tablet_token";
const CHAVE_FILA = "codariafood_tablet_fila";

export default function TabletMesa() {
  const [token, setToken] = useState("");
  const [estado, setEstado] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [semConexao, setSemConexao] = useState(false);
  const [fila, setFila] = useState<any[]>([]);
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [categoria, setCategoria] = useState<number | null>(null);
  const [montando, setMontando] = useState<any>(null);
  const [rascunho, setRascunho] = useState<any[]>([]);
  const [sairAberto, setSairAberto] = useState(false);
  const [loginEquipe, setLoginEquipe] = useState("");
  const [senhaEquipe, setSenhaEquipe] = useState("");
  const tokenRef = useRef("");
  const filaRef = useRef<any[]>([]);

  const guardarFila = useCallback((nova: any[]) => {
    filaRef.current = nova;
    setFila(nova);
    try { localStorage.setItem(CHAVE_FILA, JSON.stringify(nova)); } catch { }
  }, []);

  const chamar = useCallback(async (corpo?: any) => {
    const r = await fetch("/api/tablet", {
      method: corpo ? "POST" : "GET",
      headers: { "Content-Type": "application/json", "x-tablet-token": tokenRef.current },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(8000),
    });
    const dados = await r.json().catch(() => ({}));
    return { ok: r.ok, dados };
  }, []);

  const carregar = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const { ok, dados } = await chamar();
      setSemConexao(false);
      if (ok) { setEstado(dados); setErro(""); }
      else setErro(dados.erro || "Não foi possível carregar esta mesa");
    } catch {
      setSemConexao(true);
    }
  }, [chamar]);

  const sincronizarFila = useCallback(async () => {
    for (const item of [...filaRef.current]) {
      try {
        const { ok, dados } = await chamar({ acao: "criar_pedido", itens: item.itens, cliente_uuid: item.cliente_uuid, feito_em: item.feito_em, da_fila_offline: true });
        setSemConexao(false);
        if (ok) {
          guardarFila(filaRef.current.filter((atual) => atual.cliente_uuid !== item.cliente_uuid));
          setEstado(dados);
          setAviso(dados.conflito
            ? "Seu pedido chegou ao caixa, mas a mesa mudou no meio-tempo: a equipe vai conferir e decidir. Chame um garçom, por favor."
            : "Pedido confirmado e enviado para a cozinha. Bom apetite!");
        } else {
          guardarFila(filaRef.current.map((atual) => atual.cliente_uuid === item.cliente_uuid ? { ...atual, erro: dados.erro || "Não foi possível enviar" } : atual));
        }
      } catch {
        setSemConexao(true);
        return;
      }
    }
  }, [chamar, guardarFila]);

  useEffect(() => {
    const parametros = new URLSearchParams(window.location.search);
    const daUrl = parametros.get("token") || "";
    const guardado = daUrl || localStorage.getItem(CHAVE_TOKEN) || "";
    if (daUrl) {
      localStorage.setItem(CHAVE_TOKEN, daUrl);
      window.history.replaceState(null, "", "/tablet");
    }
    tokenRef.current = guardado;
    setToken(guardado);
    try {
      const filaGuardada = JSON.parse(localStorage.getItem(CHAVE_FILA) || "[]");
      if (Array.isArray(filaGuardada)) { filaRef.current = filaGuardada; setFila(filaGuardada); }
    } catch { }
    if (guardado) { carregar(); sincronizarFila(); }
    const intervalo = setInterval(() => { carregar(); sincronizarFila(); }, 5000);
    const aoVoltar = () => { carregar(); sincronizarFila(); };
    window.addEventListener("online", aoVoltar);
    return () => { clearInterval(intervalo); window.removeEventListener("online", aoVoltar); };
  }, [carregar, sincronizarFila]);

  async function agir(corpo: any, mensagem: string) {
    setErro("");
    try {
      const { ok, dados } = await chamar(corpo);
      setSemConexao(false);
      if (!ok) { setErro(dados.erro || "Não foi possível concluir"); return null; }
      setEstado(dados);
      if (mensagem) setAviso(mensagem);
      return dados;
    } catch {
      setSemConexao(true);
      setErro("Sem conexão com o caixa agora. Confira com a equipe e tente de novo em instantes.");
      return null;
    }
  }

  async function confirmarPedido() {
    if (!rascunho.length) return;
    const clienteUuid = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const feitoEm = new Date().toISOString();
    setErro("");
    try {
      const { ok, dados } = await chamar({ acao: "criar_pedido", itens: rascunho, cliente_uuid: clienteUuid, feito_em: feitoEm });
      setSemConexao(false);
      if (!ok) { setErro(dados.erro || "Não foi possível enviar o pedido"); return; }
      setEstado(dados);
      setRascunho([]);
      setAviso("Pedido confirmado e enviado para a cozinha. Bom apetite!");
    } catch {
      setSemConexao(true);
      guardarFila([...filaRef.current, { cliente_uuid: clienteUuid, itens: rascunho, feito_em: feitoEm }]);
      setRascunho([]);
      setAviso("Sem conexão agora: seu pedido ficou guardado neste tablet e ainda NÃO foi confirmado pela cozinha. Ele envia sozinho quando a conexão voltar.");
    }
  }

  async function sairDoModo() {
    setErro("");
    try {
      const { ok, dados } = await chamar({ acao: "sair_modo", login: loginEquipe, senha: senhaEquipe });
      if (!ok) { setErro(dados.erro || "Login ou senha da equipe não conferem"); return; }
      localStorage.removeItem(CHAVE_TOKEN);
      tokenRef.current = "";
      setToken("");
      setEstado(null);
      setSairAberto(false);
      setSenhaEquipe("");
    } catch {
      setErro("Sem conexão com o caixa: sair do modo tablet precisa confirmar o login da equipe.");
    }
  }

  const mesa = estado?.mesa;
  const totalRascunho = rascunho.reduce((soma, linha) => soma + linha.preco_centavos * linha.quantidade, 0);
  const categoriaAtual = estado?.categorias?.find((c: any) => c.id === categoria) || estado?.categorias?.[0];
  const itensCategoria = categoriaAtual ? estado.itens.filter((i: any) => i.categoria_id === categoriaAtual.id) : [];

  return (
    <main style={{ minHeight: "100dvh", background: "#0f172a", color: "#f1f5f9", padding: 20, boxSizing: "border-box" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", maxWidth: 980, margin: "0 auto" }}>
        <div>
          <strong style={{ fontSize: 28 }}>{estado?.nome_estabelecimento || "CodariaFood"}</strong>
          <div style={{ color: "#a78bfa", fontWeight: 800, fontSize: 20 }}>{mesa ? `Mesa ${mesa.numero} · self-service` : "Tablet da mesa"}</div>
        </div>
        <button className="secundario" onClick={() => setSairAberto(true)}>Equipe</button>
      </header>

      <div style={{ maxWidth: 980, margin: "16px auto 0", display: "grid", gap: 14 }}>
        {semConexao && <section className="cartao" role="alert" style={{ borderColor: "rgba(248,113,113,.8)", background: "#450a0a" }}>
          <strong style={{ color: "#fca5a5", fontSize: 20 }}>Sem conexão com o caixa</strong>
          <p style={{ color: "#fecaca", margin: "6px 0 0", fontWeight: 700 }}>Pedido lançado agora fica guardado neste tablet e a cozinha ainda não recebeu. Quando a conexão voltar, ele envia sozinho.</p>
        </section>}
        {fila.length > 0 && <section className="cartao" role="alert" style={{ borderColor: "rgba(245,158,11,.8)", background: "#451a03" }}>
          <strong style={{ color: "#fde68a", fontSize: 20 }}>⏳ {fila.length} pedido(s) aguardando confirmação</strong>
          <p style={{ color: "#fef3c7", margin: "6px 0 0", fontWeight: 700 }}>Ainda não chegou na cozinha. Não feche esta tela; assim que a conexão voltar, envia automaticamente.</p>
          {fila.map((item) => <div key={item.cliente_uuid} style={{ marginTop: 8 }}>{item.itens.map((linha: any) => `${linha.quantidade}× ${linha.nome}`).join(" · ")}{item.erro ? <span style={{ color: "#fca5a5", fontWeight: 800 }}> · {item.erro}</span> : null}</div>)}
          <button style={{ marginTop: 12 }} onClick={sincronizarFila}>Tentar enviar agora</button>
        </section>}
        {aviso && <section className="cartao" style={{ borderColor: "rgba(52,211,153,.7)", background: "#052e22" }}><strong style={{ color: "#6ee7b7", fontSize: 19 }}>{aviso}</strong></section>}
        {erro && <section className="cartao" role="alert" style={{ borderColor: "rgba(248,113,113,.8)", background: "#450a0a" }}><strong style={{ color: "#fca5a5", fontSize: 19 }}>{erro}</strong></section>}

        {!token && <section className="cartao">
          <h2 style={{ marginTop: 0 }}>Tablet não vinculado</h2>
          <p>Peça para a equipe vincular este tablet a uma mesa no caixa. Depois disso, esta tela vira o cardápio da mesa.</p>
        </section>}

        {token && mesa && mesa.estado === "livre" && <section className="cartao">
          <h2 style={{ marginTop: 0, fontSize: 30 }}>Bem-vindo! Abra sua mesa</h2>
          <p style={{ color: "#cbd5e1", fontWeight: 700 }}>Informe seu nome e telefone para começar a pedir. O pagamento é feito no balcão ao final.</p>
          <label style={{ display: "block", marginTop: 14, fontWeight: 800 }}>Seu nome (obrigatório)</label>
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Maria Silva" style={{ width: "100%", padding: 14, fontSize: 19, borderRadius: 10, border: "1px solid rgba(255,255,255,.2)", background: "#1e293b", color: "#f1f5f9", boxSizing: "border-box" }} />
          <label style={{ display: "block", marginTop: 14, fontWeight: 800 }}>Seu telefone com DDD (obrigatório)</label>
          <input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="Ex.: 48 99999-9999" inputMode="tel" style={{ width: "100%", padding: 14, fontSize: 19, borderRadius: 10, border: "1px solid rgba(255,255,255,.2)", background: "#1e293b", color: "#f1f5f9", boxSizing: "border-box" }} />
          <button className="sucesso" style={{ marginTop: 18, width: "100%", fontSize: 21, padding: 18 }} disabled={!nome.trim() || telefone.replace(/\D/g, "").length < 10}
            onClick={() => agir({ acao: "abrir_mesa_cliente", nome: nome.trim(), telefone }, `Mesa aberta, ${nome.trim().split(" ")[0]}! Escolha no cardápio abaixo.`)}>
            Abrir mesa e ver o cardápio
          </button>
        </section>}

        {token && mesa && mesa.estado === "checkout" && <section className="cartao" style={{ textAlign: "center", padding: 34 }}>
          <h2 style={{ marginTop: 0, fontSize: 34 }}>Conta fechada{mesa.cliente_nome ? `, ${mesa.cliente_nome.split(" ")[0]}` : ""}!</h2>
          <p style={{ fontSize: 22, fontWeight: 800, color: "#fde68a" }}>Dirija-se ao PDV (balcão) para pagar {reais(mesa.total_centavos)}.</p>
          <p style={{ color: "#cbd5e1", fontWeight: 700 }}>A equipe já foi avisada. Obrigado pela visita!</p>
        </section>}

        {token && mesa && mesa.estado === "limpeza" && <section className="cartao" style={{ textAlign: "center", padding: 34 }}>
          <h2 style={{ marginTop: 0, fontSize: 30 }}>Obrigado pela visita!</h2>
          <p style={{ color: "#cbd5e1", fontWeight: 700 }}>A equipe está preparando a mesa para os próximos clientes.</p>
        </section>}

        {token && mesa && mesa.estado === "aberta" && <>
          <section className="cartao">
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              <strong style={{ fontSize: 21 }}>{mesa.cliente_nome || "Sua mesa"} · total até agora {reais(mesa.total_centavos)}</strong>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button className="secundario" disabled={mesa.chamado_garcom} onClick={() => agir({ acao: "chamar_garcom" }, "Garçom chamado! Ele já vem.")}>
                  {mesa.chamado_garcom ? "Garçom a caminho…" : "Chamar garçom"}
                </button>
                <button onClick={() => agir({ acao: "fechar_conta" }, "")}>Pedir a conta e fechar</button>
              </div>
            </div>
            {estado.pedidos.length > 0 && <div style={{ marginTop: 14, display: "grid", gap: 8 }}>
              <strong>Seus pedidos</strong>
              {estado.pedidos.map((pedido: any) => <div key={pedido.id} style={{ background: "#1e293b", borderRadius: 12, padding: "10px 14px" }}>
                <strong>Pedido {pedido.id}</strong> · {pedido.estado === "feito" ? "na fila da cozinha" : pedido.estado === "preparo" ? "em preparo" : pedido.estado === "finalizado" ? "pronto" : "entregue"} · {reais(pedido.total_centavos)}
                <div style={{ color: "#cbd5e1" }}>{pedido.itens.map((linha: any) => `${linha.quantidade}× ${linha.nome}`).join(" · ")}</div>
              </div>)}
            </div>}
          </section>

          <section className="cartao">
            <h2 style={{ marginTop: 0 }}>Cardápio</h2>
            <nav style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {estado.categorias.map((cat: any) => <button key={cat.id} className={categoriaAtual?.id === cat.id ? "" : "secundario"} onClick={() => setCategoria(cat.id)}>{cat.nome}</button>)}
            </nav>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(170px,1fr))", gap: 10, marginTop: 14 }}>
              {itensCategoria.map((item: any) => {
                const semEstoque = estado.controla_estoque && estado.bloqueio_estoque && item.estoque_quantidade !== null && item.estoque_quantidade !== undefined && item.estoque_quantidade <= 0;
                return <button key={item.id} className="secundario" disabled={semEstoque} style={{ minHeight: 84, textAlign: "left", fontSize: 18 }}
                  onClick={() => setMontando({ ...item, quantidade: 1, opcionaisEscolhidos: [], retiradasEscolhidas: [], observacao: "" })}>
                  {item.nome}<br /><small style={{ color: "#a78bfa", fontWeight: 800 }}>{reais(item.preco_centavos)}{semEstoque ? " · esgotado" : ""}</small>
                </button>;
              })}
              {itensCategoria.length === 0 && <p style={{ color: "#9ca3af" }}>Nenhum item nesta categoria.</p>}
            </div>

            {montando && <div style={{ marginTop: 16, background: "#1e293b", borderRadius: 14, padding: 16 }}>
              <strong style={{ fontSize: 24 }}>{montando.nome} · {reais(montando.preco_centavos)}</strong>
              <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 12 }}>
                <button className="secundario" onClick={() => setMontando({ ...montando, quantidade: Math.max(1, montando.quantidade - 1) })}>−</button>
                <strong style={{ fontSize: 24, minWidth: 36, textAlign: "center" }}>{montando.quantidade}</strong>
                <button className="secundario" onClick={() => setMontando({ ...montando, quantidade: Math.min(99, montando.quantidade + 1) })}>+</button>
              </div>
              {lista(montando.retiradas).length > 0 && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                {lista(montando.retiradas).map((r) => {
                  const ativo = montando.retiradasEscolhidas.includes(r);
                  return <button key={r} className={ativo ? "perigo" : "secundario"} onClick={() => setMontando({ ...montando, retiradasEscolhidas: ativo ? montando.retiradasEscolhidas.filter((x: string) => x !== r) : [...montando.retiradasEscolhidas, r] })}>SEM {r.toUpperCase()}</button>;
                })}
              </div>}
              {lista(montando.opcionais).length > 0 && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                {lista(montando.opcionais).map((o) => {
                  const ativo = montando.opcionaisEscolhidos.includes(o);
                  return <button key={o} className={ativo ? "sucesso" : "secundario"} onClick={() => setMontando({ ...montando, opcionaisEscolhidos: ativo ? montando.opcionaisEscolhidos.filter((x: string) => x !== o) : [...montando.opcionaisEscolhidos, o] })}>+ {o}</button>;
                })}
              </div>}
              <input value={montando.observacao} onChange={(e) => setMontando({ ...montando, observacao: e.target.value })} placeholder="Observação (ex.: ponto da carne)" style={{ width: "100%", marginTop: 12, padding: 12, fontSize: 17, borderRadius: 10, border: "1px solid rgba(255,255,255,.2)", background: "#0f172a", color: "#f1f5f9", boxSizing: "border-box" }} />
              <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
                <button onClick={() => { setRascunho([...rascunho, { item_id: montando.id, nome: montando.nome, preco_centavos: montando.preco_centavos, quantidade: montando.quantidade, opcionais: montando.opcionaisEscolhidos, retiradas: montando.retiradasEscolhidas, observacao: montando.observacao }]); setMontando(null); }}>Adicionar ao pedido</button>
                <button className="secundario" onClick={() => setMontando(null)}>Cancelar</button>
              </div>
            </div>}

            {rascunho.length > 0 && <div style={{ marginTop: 16 }}>
              <h3>Pedido ainda não confirmado</h3>
              {rascunho.map((linha, indice) => <div key={indice} style={{ display: "flex", justifyContent: "space-between", gap: 10, background: "#1e293b", borderRadius: 12, padding: "10px 14px", marginTop: 8, alignItems: "center" }}>
                <span><strong>{linha.quantidade}× {linha.nome}</strong>{linha.observacao ? ` · ${linha.observacao}` : ""}</span>
                <span style={{ display: "flex", gap: 10, alignItems: "center" }}><strong>{reais(linha.preco_centavos * linha.quantidade)}</strong>
                  <button className="perigo" onClick={() => setRascunho(rascunho.filter((_, i) => i !== indice))}>Excluir</button></span>
              </div>)}
              <button className="sucesso" style={{ marginTop: 14, width: "100%", fontSize: 20, padding: 16 }} onClick={confirmarPedido}>Confirmar pedido · {reais(totalRascunho)}</button>
              <p style={{ color: "#9ca3af", fontWeight: 700 }}>Depois de confirmado, o pedido vai para a cozinha e não pode ser cancelado pelo tablet. Precisou mudar algo? Chame o garçom.</p>
            </div>}
          </section>
        </>}
      </div>

      {sairAberto && <div style={{ position: "fixed", inset: 0, background: "rgba(2,6,23,.8)", display: "grid", placeItems: "center", padding: 16, zIndex: 50 }}>
        <section className="cartao" style={{ width: "min(440px,100%)" }}>
          <h2 style={{ marginTop: 0 }}>Área da equipe</h2>
          <p style={{ color: "#cbd5e1", fontWeight: 700 }}>Sair do modo tablet só com login e senha da equipe.</p>
          <input value={loginEquipe} onChange={(e) => setLoginEquipe(e.target.value)} placeholder="Login da equipe" autoComplete="off" name="codariafood-equipe-acesso" data-lpignore="true" data-1p-ignore="true" style={{ width: "100%", padding: 13, fontSize: 18, borderRadius: 10, border: "1px solid rgba(255,255,255,.2)", background: "#1e293b", color: "#f1f5f9", boxSizing: "border-box" }} />
          <input value={senhaEquipe} onChange={(e) => setSenhaEquipe(e.target.value)} placeholder="Senha" type="password" autoComplete="off" name="codariafood-equipe-senha" data-lpignore="true" data-1p-ignore="true" style={{ width: "100%", marginTop: 10, padding: 13, fontSize: 18, borderRadius: 10, border: "1px solid rgba(255,255,255,.2)", background: "#1e293b", color: "#f1f5f9", boxSizing: "border-box" }} />
          <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
            <button className="perigo" onClick={sairDoModo}>Sair do modo tablet</button>
            <button className="secundario" onClick={() => setSairAberto(false)}>Voltar</button>
          </div>
        </section>
      </div>}
    </main>
  );
}
