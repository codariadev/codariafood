export default function TelaCozinha({ ctx }: { ctx: any }) {
  const { estado, fila, avisoCozinhaAtivo, silenciarSomCozinha, pedidoAtual, setPedidoSelecionado, itensDoPedido, marcos, agir, estadosPedido, minutos } = ctx;
  return (
      <div className="cozinha-grade">
        {avisoCozinhaAtivo && <button className="perigo" style={{ gridColumn: "1 / -1", fontSize: 26, padding: "20px 28px" }} onClick={silenciarSomCozinha}>Pedido novo aguardando · aperte Espaço para silenciar o aviso</button>}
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
          <h2 style={{ marginTop: 0, fontSize: 24 }}>Próximos</h2>
          <div className="cozinha-fila">
            {fila.filter((p: any) => p.estado === "feito").map((p: any) => (
              <button key={p.id} className="secundario" onClick={() => setPedidoSelecionado(p.id)} style={{ minHeight: 72, textAlign: "left", borderColor: pedidoAtual?.id === p.id ? "#a78bfa" : undefined, borderWidth: 2 }}>
                <span style={{ fontSize: 28, fontWeight: 800 }}>Pedido {p.id}</span>
              </button>
            ))}
            {fila.filter((p: any) => p.estado === "feito").length === 0 && <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum.</p>}
          </div>
        </aside>
      </div>
  );
}
