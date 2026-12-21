import { useState } from "react";

export default function TelaDono({ ctx }: { ctx: any }) {
  const { estado, papel, aba, setAba, fila, cartaoPedido, mesasVisiveis, mesaSelecionada, setMesaSelecionada, setRascunho, setItemMontando, agir, mesaAtual, totalMesa, mostrarComanda, pedidosDaMesa, montadorPedido, reais, hora, estadosMesa, areas, setAreas, item, setItem, categoria, setCategoria, config, setConfig, pessoa, setPessoa, papeis, modalMesaGarcom, abrirCheckoutPdv } = ctx;
  const dono = papel === "dono";
  const garcom = false;
  const [periodo, setPeriodo] = useState("hoje");
  const conteudoOperacao = <>
  <section className="cartao pdv-mesas">
    <h2 style={{ marginTop: 0 }}>{garcom ? "Mesas abertas" : "Mesas"}</h2>
    {garcom && <p style={{ color: "#9ca3af" }}>Na correria, aqui aparecem todas as mesas abertas, incluindo checkout e aguardando limpeza, indiferente de quem abriu.</p>}
    {mesasVisiveis.length === 0 && <p>Nenhuma mesa aberta no momento.</p>}
    {estado.areas.map((area: any) => {
      const mesas = mesasVisiveis.filter((m: any) => m.area_id === area.id);
      if (!mesas.length) return null;
      return <div key={area.id} style={{ marginTop: 18 }}>
        <h3 style={{ color: "#9ca3af" }}>{area.nome}</h3>
        <div style={{ display: "grid", gridTemplateColumns: garcom ? "repeat(auto-fill,minmax(132px,1fr))" : "repeat(auto-fill,minmax(92px,1fr))", gap: garcom ? 10 : 8 }}>
          {mesas.map((mesa: any) => <button key={mesa.id} className={mesa.estado === "livre" ? "secundario" : ""} onClick={() => { setMesaSelecionada(mesa.numero); setRascunho([]); setItemMontando(null); }} style={{ minHeight: garcom ? 104 : 68, fontSize: garcom ? 19 : 16, padding: garcom ? undefined : "8px 6px", background: mesa.estado === "limpeza" ? "rgba(245,158,11,.32)" : mesa.estado === "checkout" ? "rgba(249,115,22,.28)" : undefined, color: mesa.estado === "limpeza" ? "#fde68a" : mesa.estado === "checkout" ? "#fdba74" : undefined, border: mesaSelecionada === mesa.numero ? "3px solid #f3f4f6" : mesa.estado === "limpeza" ? "2px solid #f59e0b" : mesa.estado === "checkout" ? "2px solid #f97316" : undefined }}>
            Mesa {mesa.numero}<br />
            <small>{mesa.estado === "livre" ? "Livre" : mesa.estado === "aberta" ? `${mesa.aberta_por_nome || "Aberta"} · ${reais(mesa.total_centavos || 0)}` : `${estadosMesa[mesa.estado].nome} · ${reais(mesa.total_centavos || 0)}`}</small>
            {mesa.pedidos_prontos > 0 && <><br /><small style={{ fontWeight: 800, color: "green" }}>● {mesa.pedidos_prontos} pronto(s)</small></>}
          </button>)}
        </div>
      </div>;
    })}
    {garcom && <details style={{ marginTop: 22 }}>
      <summary style={{ cursor: "pointer", fontSize: 21, fontWeight: 800, color: "#a78bfa" }}>Abrir mesa</summary>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(132px,1fr))", gap: 10, marginTop: 14 }}>
        {estado.mesas.filter((m: any) => m.estado === "livre").map((mesa: any) => <button key={mesa.id} className="secundario" onClick={async () => { const dados = await agir({ acao: "abrir_mesa", numero: mesa.numero }, `Mesa ${mesa.numero} aberta`); if (dados) setMesaSelecionada(mesa.numero); }} style={{ minHeight: 104, fontSize: 19 }}>Mesa {mesa.numero}<br /><small>{mesa.area}</small></button>)}
      </div>
    </details>}
  </section>

  {mesaAtual && !garcom && <div className="modal-fundo" style={{ zIndex: 70, placeItems: "center", padding: 12 }} onClick={() => setMesaSelecionada(null)}>
    <section className="cartao modal-dono" onClick={(e) => e.stopPropagation()}>
      <div className="modal-dono-cabecalho" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <h2 style={{ margin: 0, fontSize: 24 }}>Mesa {mesaAtual.numero} · {mesaAtual.area}</h2>
        <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <span className="selo" style={{ color: estadosMesa[mesaAtual.estado].cor, background: estadosMesa[mesaAtual.estado].fundo, fontSize: 13, padding: "6px 12px" }}>{mesaAtual.estado === "livre" ? "Livre" : mesaAtual.estado === "aberta" ? `Aberta por ${mesaAtual.aberta_por_nome || ""} às ${hora(mesaAtual.aberta_em)}` : estadosMesa[mesaAtual.estado].nome}</span>
          <button className="secundario" aria-label="Fechar" onClick={() => setMesaSelecionada(null)} style={{ minWidth: 40, minHeight: 40, fontSize: 17, padding: 6 }}>✕</button>
        </span>
      </div>
      {mesaAtual.estado === "livre" ? <div className="modal-dono-corpo" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
        <div className="modal-dono-coluna">
          <button style={{ fontSize: 17, padding: "13px 24px" }} onClick={() => agir({ acao: "abrir_mesa", numero: mesaAtual.numero }, `Mesa ${mesaAtual.numero} aberta`)}>Abrir mesa {mesaAtual.numero}</button>
        </div>
      </div> : <>
        <div className="modal-dono-corpo" style={mesaAtual.estado === "aberta" ? undefined : { gridTemplateColumns: "minmax(0,1fr)" }}>
          <div className="modal-dono-coluna">
            <p style={{ fontSize: 19, margin: "0 0 10px" }}>{mesaAtual.estado === "aberta" ? "Total da mesa" : "Total do checkout"}: <strong style={{ color: "#a78bfa" }}>{reais(totalMesa)}</strong></p>
            <button className="secundario" style={{ marginBottom: 10, fontSize: 14, padding: "9px 14px" }} onClick={() => mostrarComanda(mesaAtual.numero)}>QR da comanda do cliente</button>
            {mesaAtual.checkout_em && <p style={{ color: "#fdba74", fontWeight: 700, margin: "0 0 10px", fontSize: 14 }}>Checkout por {mesaAtual.checkout_por_nome} às {hora(mesaAtual.checkout_em)}{mesaAtual.checkout_confirmado_em ? ` · confirmado por ${mesaAtual.checkout_confirmado_por_nome} às ${hora(mesaAtual.checkout_confirmado_em)}` : " · aguardando confirmação do caixa"}</p>}
            {mesaAtual.estado === "limpeza" && <p style={{ color: "#fde68a", fontWeight: 800, fontSize: 16, margin: "0 0 10px" }}>Aguardando limpeza. Só libera depois de limpar.</p>}
            {pedidosDaMesa.length === 0 && <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum pedido lançado nesta mesa ainda.</p>}
            <div style={{ display: "grid", gap: 8 }}>{pedidosDaMesa.map((p: any) => cartaoPedido(p, false, true))}</div>
          </div>
          {mesaAtual.estado === "aberta" && <div className="modal-dono-coluna">
            {montadorPedido(true)}
          </div>}
        </div>
        <div className="modal-dono-rodape">
          {mesaAtual.estado === "aberta" && <button style={{ fontSize: 16, padding: "12px 28px", minWidth: 220 }} onClick={() => abrirCheckoutPdv(mesaAtual.numero)}>Checkout</button>}
          {mesaAtual.estado === "checkout" && <button className="sucesso" style={{ fontSize: 16, padding: "12px 28px", minWidth: 220 }} onClick={() => abrirCheckoutPdv(mesaAtual.numero)}>Confirmar checkout no PDV</button>}
          {mesaAtual.estado === "limpeza" && <button className="sucesso" style={{ fontSize: 16, padding: "12px 28px", minWidth: 220 }} onClick={async () => { const dados = await agir({ acao: "liberar_mesa", numero: mesaAtual.numero }, `Mesa ${mesaAtual.numero} limpa e liberada`); if (dados) setMesaSelecionada(null); }}>Mesa limpa / Liberar</button>}
        </div>
      </>}
    </section>
  </div>}
  </>;
  const listaCardapio = <section className="cartao pdv-rolagem">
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
                <button className="secundario" onClick={() => { setItem({ id: i.id, categoria_id: i.categoria_id, nome: i.nome, preco: (i.preco_centavos / 100).toFixed(2).replace(".", ","), opcionais: i.opcionais, retiradas: i.retiradas }); setAba("cardapio"); }}>Editar</button>
                <button className="perigo" onClick={() => agir({ acao: "excluir_item", id: i.id }, "Item retirado do cardápio")}>Excluir</button>
              </div>}
            </article>)}
          </div>
        </div>)}
      </section>;

  const financeiro = estado.financeiro;
  const relatorios = estado.relatorios;
  const resumo = financeiro?.periodos?.[periodo];
  const formas: Record<string, string> = { dinheiro: "Dinheiro", cartao: "Cartão", pix: "Pix" };
  const cartaoResumo = (titulo: string, valor: string, detalhe?: string) => <article className="cartao painel-cartao">
    <div style={{ color: "#9ca3af", fontSize: 13, fontWeight: 700 }}>{titulo}</div>
    <div style={{ fontSize: 28, fontWeight: 800, color: "#a78bfa", marginTop: 4 }}>{valor}</div>
    {detalhe && <div style={{ color: "#9ca3af", fontSize: 13, marginTop: 2 }}>{detalhe}</div>}
  </article>;
  const secaoFinanceiro = <div className="pdv-rolagem painel-secao">
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <h2 style={{ margin: 0 }}>Financeiro</h2>
      <nav style={{ display: "flex", gap: 8 }}>
        {[["hoje", "Hoje"], ["7", "7 dias"], ["30", "30 dias"]].map(([valor, nome]) => <button key={valor} className={periodo === valor ? "" : "secundario"} onClick={() => setPeriodo(valor)}>{nome}</button>)}
      </nav>
    </div>
    {!resumo ? <p style={{ color: "#9ca3af" }}>Sem dados financeiros ainda. Finalize um checkout no PDV para ver os números aqui.</p> : <>
      <div className="painel-grade">
        {cartaoResumo("Total vendido", reais(resumo.total_centavos), `${resumo.checkouts} checkout(s) no período`)}
        {cartaoResumo("Ticket médio", reais(resumo.ticket_medio_centavos), "por mesa fechada")}
        {cartaoResumo("Descontos dados", reais(resumo.desconto_centavos))}
        {cartaoResumo("Acréscimos", reais(resumo.acrescimo_centavos))}
      </div>
      <section className="cartao" style={{ marginTop: 14 }}>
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
      </section>
      <section className="cartao" style={{ marginTop: 14 }}>
        <h3 style={{ marginTop: 0 }}>Pagamentos recentes</h3>
        {financeiro.recentes.length === 0 && <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum pagamento registrado ainda.</p>}
        <div className="painel-lista">
          {financeiro.recentes.map((pagamento: any) => <div key={pagamento.id} className="painel-linha">
            <span><strong>Mesa {pagamento.mesa_numero}</strong> · {new Date(pagamento.criado_em).toLocaleDateString("pt-BR")} às {hora(pagamento.criado_em)}</span>
            <span>{formas[pagamento.forma] || pagamento.forma}</span>
            <span style={{ color: "#9ca3af" }}>{pagamento.usuario_nome || ""}{pagamento.troco_centavos ? ` · troco ${reais(pagamento.troco_centavos)}` : ""}{pagamento.desconto_centavos ? ` · desconto ${reais(pagamento.desconto_centavos)}` : ""}</span>
            <strong style={{ color: "#a78bfa" }}>{reais(pagamento.total_centavos)}</strong>
          </div>)}
        </div>
      </section>
    </>}
  </div>;
  const tempo = (valor: any) => valor?.media_minutos === null || valor?.media_minutos === undefined ? "—" : `${String(valor.media_minutos).replace(".", ",")} min`;
  const secaoRelatorios = <div className="pdv-rolagem painel-secao">
    <h2 style={{ margin: 0 }}>Relatórios <small style={{ color: "#9ca3af", fontSize: 14 }}>últimos 30 dias</small></h2>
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
      <nav style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap", flex: "0 0 auto" }}>
        {[["operacao", "Mesas e pedidos"], ["cardapio", "Cardápio"]].map(([valor, nome]) => <button key={valor} className={aba === valor ? "" : "secundario"} onClick={() => setAba(valor)}>{nome}</button>)}
      </nav>
      {aba === "operacao" && conteudoOperacao}
      {aba === "cardapio" && listaCardapio}
    </div>
  );
  const secoes: [string, string][] = [["operacao", "Operação"], ["financeiro", "Financeiro"], ["relatorios", "Relatórios"], ["cardapio", "Cardápio"], ["equipe", "Equipe"], ["config", "Configurações"]];
  return (
    <div className="dono-layout">
      <aside className="dono-sidebar">
        <div className="dono-sidebar-titulo">Painel do dono</div>
        <nav className="dono-nav">
          {secoes.map(([valor, nome]) => <button key={valor} className={aba === valor ? "dono-nav-ativo" : "secundario"} onClick={() => setAba(valor)}>{nome}</button>)}
        </nav>
        <p className="dono-sidebar-rodape">Digite o número da mesa e Enter na Operação para abrir direto.</p>
      </aside>
      <div className="dono-conteudo">
        {aba === "operacao" && conteudoOperacao}
        {aba === "financeiro" && secaoFinanceiro}
        {aba === "relatorios" && secaoRelatorios}
        {aba === "cardapio" && <div className="pdv-rolagem painel-secao">
          {listaCardapio}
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
        </div>}
        {aba === "equipe" && <div className="pdv-rolagem painel-secao">
        <section className="cartao" style={{ marginTop: 20 }}>
          <h2 style={{ marginTop: 0 }}>Pessoas e PINs</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 }}>
            {estado.usuarios.map((u: any) => <button key={u.id} className="secundario" onClick={() => setPessoa({ id: u.id, nome: u.nome, papel: u.papel, pin: "", ativo: Boolean(u.ativo) })} style={{ textAlign: "left", minHeight: 76 }}>{u.nome}<br /><small>{papeis[u.papel]} · {u.ativo ? "ativo" : "desativado"}</small></button>)}
          </div>
          <h3>{pessoa.id ? "Editar pessoa" : "Nova pessoa"}</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
            <label>Nome<input value={pessoa.nome} onChange={(e) => setPessoa({ ...pessoa, nome: e.target.value })} /></label>
            <label>Função<select value={pessoa.papel} onChange={(e) => setPessoa({ ...pessoa, papel: e.target.value })}>{Object.entries(papeis as Record<string, string>).map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}</select></label>
            <label>{pessoa.id ? "Novo PIN, se quiser trocar" : "PIN"}<input inputMode="numeric" type="password" value={pessoa.pin} onChange={(e) => setPessoa({ ...pessoa, pin: e.target.value.replace(/\D/g, "") })} /></label>
            <label>Situação<select value={pessoa.ativo ? "sim" : "nao"} onChange={(e) => setPessoa({ ...pessoa, ativo: e.target.value === "sim" })}><option value="sim">Ativo</option><option value="nao">Desativado</option></select></label>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button onClick={() => agir({ acao: "salvar_usuario", ...pessoa }, "Pessoa salva")}>Salvar pessoa</button>
            <button className="secundario" onClick={() => setPessoa({ id: 0, nome: "", papel: "garcom", pin: "", ativo: true })}>Nova pessoa</button>
          </div>
        </section>
        </div>}
        {aba === "config" && <div className="pdv-rolagem painel-secao">
        <section className="cartao" style={{ marginTop: 20 }}>
          <h2 style={{ marginTop: 0 }}>Mesas internas e externas</h2>
          <p style={{ color: "#9ca3af" }}>Defina a numeração de cada área. Exemplo: internas de 1 a 20 e externas de 21 a 35.</p>
          {areas.map((area: any, indice: number) => <div key={area.id} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, alignItems: "end", marginTop: 14 }}>
            <label>Nome da área<input value={area.nome} onChange={(e) => setAreas(areas.map((a: any, i: number) => i === indice ? { ...a, nome: e.target.value } : a))} /></label>
            <label>Primeiro número<input inputMode="numeric" value={area.numero_inicial} onChange={(e) => setAreas(areas.map((a: any, i: number) => i === indice ? { ...a, numero_inicial: e.target.value } : a))} /></label>
            <label>Quantidade de mesas<input inputMode="numeric" value={area.quantidade} onChange={(e) => setAreas(areas.map((a: any, i: number) => i === indice ? { ...a, quantidade: e.target.value } : a))} /></label>
            <button onClick={() => agir({ acao: "salvar_area", ...area }, `Área ${area.nome} atualizada`)}>Salvar área</button>
          </div>)}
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
        </div>}
      </div>
    </div>
  );
}
