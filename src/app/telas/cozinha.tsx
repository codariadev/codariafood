export default function TelaCozinha({ ctx }: { ctx: any }) {
  const { estado, fila, avisoCozinhaAtivo, silenciarSomCozinha, pedidoAtual, setPedidoSelecionado, itensDoPedido, marcos, agir, estadosPedido, minutos } = ctx;
  return (
      <div className="cozinha-grade">
        {avisoCozinhaAtivo && <button className="perigo" style={{ gridColumn: "1 / -1", fontSize: 26, padding: "20px 28px" }} onClick={silenciarSomCozinha}>Pedido novo aguardando · tocar para silenciar o aviso</button>}
        <section className="cartao">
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
          <p style={{ color: "#9ca3af", marginTop: 0 }}>Digite o número e Enter para iniciar. Digite de novo para finalizar. Enter sem número silencia o aviso.</p>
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
      </div>
  );
}
