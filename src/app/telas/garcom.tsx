export default function TelaGarcom({ ctx }: { ctx: any }) {
  const { estado, papel, aba, setAba, fila, cartaoPedido, mesasVisiveis, mesaSelecionada, setMesaSelecionada, setRascunho, setItemMontando, agir, mesaAtual, totalMesa, mostrarComanda, pedidosDaMesa, montadorPedido, reais, hora, estadosMesa, areas, setAreas, item, setItem, categoria, setCategoria, config, setConfig, pessoa, setPessoa, papeis, modalMesaGarcom, nomeMesa, estadoNome, aguardandoNome, liberarBotao, liberadaMensagem, abrirBotao, referenciaComanda, acaoGarcom, painelGarcom } = ctx;
  const dono = false;
  const garcom = true;

  
  return (
    <>
        {aba === "operacao" && <>
          {painelGarcom && <section className="cartao" style={{ marginBottom: 14, borderColor: "rgba(167,139,250,.55)" }}>
            <h2 style={{ marginTop: 0 }}>Acompanhar pedidos</h2>
            <p style={{ color: "#9ca3af", marginTop: 0 }}>Ponto fixo sem garçom logado: monte o pedido e confirme com seu PIN. Para entregar um pedido pronto, o PIN identifica quem entregou.</p>
            {fila.length === 0 ? <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum pedido em andamento agora.</p> : <div style={{ display: "grid", gap: 8 }}>
              {fila.map((p: any) => { const mesa = estado.mesas.find((m: any) => m.numero === p.mesa_numero); return <div key={p.id} className="painel-linha"><strong>Pedido {p.id} · {mesa ? nomeMesa(mesa) : (p.mesa_numero >= 951 && p.mesa_numero <= 960 ? `Entrega ${p.mesa_numero - 950}` : p.mesa_numero >= 901 && p.mesa_numero <= 910 ? `Balcão ${p.mesa_numero - 900}` : `Mesa ${p.mesa_numero}`)}</strong><span>{p.estado === "finalizado" ? "Pronto para entregar" : p.estado === "preparo" ? "Em preparo na cozinha" : "Aguardando preparo"}</span><span>{hora(p.feito_em)}</span></div>; })}
            </div>}
          </section>}
          {fila.some((p: any) => p.estado === "finalizado") && <section className="cartao" style={{ borderColor: "rgba(52,211,153,.55)" }}>
            <h2 style={{ marginTop: 0, color: "#6ee7b7" }}>Pedidos prontos para entregar</h2>
            <div style={{ display: "grid", gap: 12 }}>{fila.filter((p: any) => p.estado === "finalizado").map((p: any) => cartaoPedido(p))}</div>
          </section>}
          <section className="cartao" style={{ marginTop: 14 }}>
            <h2 style={{ marginTop: 0 }}>{garcom ? "Comandas abertas" : "Mesas"}</h2>
            {garcom && <p style={{ color: "#9ca3af" }}>Na correria, aqui aparecem todas as comandas abertas: mesas, balcão e entregas, incluindo checkout e aguardando limpeza ou liberação, indiferente de quem abriu.</p>}
            {mesasVisiveis.length === 0 && <p>Nenhuma comanda aberta no momento.</p>}
            {estado.areas.map((area: any) => {
              const mesas = mesasVisiveis.filter((m: any) => m.area_id === area.id);
              if (!mesas.length) return null;
              return <div key={area.id} style={{ marginTop: 18 }}>
                <h3 style={{ color: "#9ca3af" }}>{area.nome}</h3>
                <div style={{ display: "grid", gridTemplateColumns: garcom ? "repeat(auto-fill,minmax(132px,1fr))" : "repeat(auto-fill,minmax(92px,1fr))", gap: garcom ? 10 : 8 }}>
                  {mesas.map((mesa: any) => <button key={mesa.id} className={mesa.estado === "livre" ? "secundario" : ""} onClick={() => { setMesaSelecionada(mesa.numero); setRascunho([]); setItemMontando(null); }} style={{ minHeight: garcom ? 104 : 68, fontSize: garcom ? 19 : 16, padding: garcom ? undefined : "8px 6px", background: mesa.estado === "limpeza" ? "rgba(245,158,11,.32)" : mesa.estado === "checkout" ? "rgba(249,115,22,.28)" : undefined, color: mesa.estado === "limpeza" ? "#fde68a" : mesa.estado === "checkout" ? "#fdba74" : undefined, border: mesaSelecionada === mesa.numero ? "3px solid #a78bfa" : mesa.estado === "limpeza" ? "2px solid #f59e0b" : mesa.estado === "checkout" ? "2px solid #f97316" : undefined }}>
                    {nomeMesa(mesa)}<br />
                    <small>{mesa.estado === "livre" ? "Livre" : mesa.estado === "aberta" ? `${mesa.aberta_por_nome || "Aberta"} · ${reais(mesa.total_centavos || 0)}` : `${estadoNome(mesa.estado, mesa.tipo)} · ${reais(mesa.total_centavos || 0)}`}</small>
                    {mesa.pedidos_prontos > 0 && <><br /><small style={{ fontWeight: 800, color: "#34d399" }}>● {mesa.pedidos_prontos} pronto(s)</small></>}
                  </button>)}
                </div>
              </div>;
            })}
            {garcom && <details style={{ marginTop: 22 }}>
              <summary style={{ cursor: "pointer", fontSize: 21, fontWeight: 800, color: "#a78bfa" }}>Abrir mesa</summary>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(132px,1fr))", gap: 10, marginTop: 14 }}>
                {estado.mesas.filter((m: any) => m.estado === "livre" && m.tipo !== "balcao" && m.tipo !== "entrega").map((mesa: any) => <button key={mesa.id} className="secundario" onClick={async () => { const dados = await acaoGarcom({ acao: "abrir_mesa", numero: mesa.numero }, `Mesa ${mesa.numero} aberta`, "Quem está abrindo esta mesa?"); if (dados) setMesaSelecionada(mesa.numero); }} style={{ minHeight: 104, fontSize: 19 }}>Mesa {mesa.numero}<br /><small>{mesa.area}</small></button>)}
              </div>
            </details>}
          </section>

          {mesaAtual && !garcom && <section className="cartao" style={{ marginTop: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              <h2 style={{ margin: 0, fontSize: 30 }}>{nomeMesa(mesaAtual)}{mesaAtual.tipo === "mesa" ? ` · ${mesaAtual.area}` : ""}</h2>
              <span className="selo" style={{ color: estadosMesa[mesaAtual.estado].cor, background: estadosMesa[mesaAtual.estado].fundo, fontSize: 14, padding: "7px 14px" }}>{mesaAtual.estado === "livre" ? "Livre" : mesaAtual.estado === "aberta" ? `Aberta por ${mesaAtual.aberta_por_nome || ""} às ${hora(mesaAtual.aberta_em)}` : estadoNome(mesaAtual.estado, mesaAtual.tipo)}</span>
            </div>
            {mesaAtual.estado === "livre" ? <button style={{ marginTop: 18, fontSize: 19, padding: "16px 28px" }} onClick={() => agir({ acao: "abrir_mesa", numero: mesaAtual.numero }, `${nomeMesa(mesaAtual)} aberta`)}>{abrirBotao(mesaAtual)}</button> : <>
              <p style={{ fontSize: 22 }}>{mesaAtual.estado === "aberta" ? (mesaAtual.tipo === "entrega" ? "Total da entrega" : mesaAtual.tipo === "balcao" ? "Total do balcão" : "Total da mesa") : "Total do checkout"}: <strong style={{ color: "#a78bfa" }}>{reais(totalMesa)}</strong></p>
              <button className="secundario" style={{ marginBottom: 14 }} onClick={() => mostrarComanda(mesaAtual.numero)}>QR da comanda do cliente</button>
              {mesaAtual.checkout_em && <p style={{ color: "#fdba74", fontWeight: 700 }}>Checkout por {mesaAtual.checkout_por_nome} às {hora(mesaAtual.checkout_em)}{mesaAtual.checkout_confirmado_em ? ` · confirmado por ${mesaAtual.checkout_confirmado_por_nome} às ${hora(mesaAtual.checkout_confirmado_em)}` : " · aguardando confirmação do caixa"}</p>}
              {mesaAtual.estado === "limpeza" && <p style={{ color: "#fde68a", fontWeight: 800, fontSize: 19 }}>{mesaAtual.tipo === "mesa" ? "Aguardando limpeza. Só libera depois de limpar." : "Aguardando liberação da comanda."}</p>}
              {pedidosDaMesa.length === 0 && <p style={{ color: "#9ca3af" }}>Nenhum pedido lançado {mesaAtual.tipo === "entrega" ? "nesta entrega" : mesaAtual.tipo === "balcao" ? "neste balcão" : "nesta mesa"} ainda.</p>}
              <div style={{ display: "grid", gap: 12 }}>{pedidosDaMesa.map((p: any) => cartaoPedido(p, false))}</div>
              {montadorPedido()}
              {mesaAtual.estado === "aberta" && <button style={{ marginTop: 18, fontSize: 19, padding: "16px 32px" }} onClick={() => agir({ acao: "checkout_mesa", numero: mesaAtual.numero }, `Checkout ${referenciaComanda(mesaAtual.numero, mesaAtual.tipo)} feito; ${aguardandoNome(mesaAtual.tipo).toLowerCase()}`)}>Checkout</button>}
              {mesaAtual.estado === "checkout" && <button className="sucesso" style={{ marginTop: 18, fontSize: 19, padding: "16px 32px" }} onClick={() => agir({ acao: "confirmar_checkout", numero: mesaAtual.numero }, `Checkout ${referenciaComanda(mesaAtual.numero, mesaAtual.tipo)} confirmado; ${aguardandoNome(mesaAtual.tipo).toLowerCase()}`)}>Confirmar checkout</button>}
              {mesaAtual.estado === "limpeza" && <button className="sucesso" style={{ marginTop: 18, fontSize: 19, padding: "16px 32px" }} onClick={async () => { const dados = await agir({ acao: "liberar_mesa", numero: mesaAtual.numero }, liberadaMensagem(mesaAtual)); if (dados) setMesaSelecionada(null); }}>{liberarBotao(mesaAtual.tipo)}</button>}
            </>}
          </section>}
        </>}

        {aba === "cardapio" && <section className="cartao">
          <h2 style={{ marginTop: 0 }}>Cardápio</h2>
          {estado.categorias.map((cat: any) => <div key={cat.id}>
            <h3 style={{ color: "#9ca3af" }}>{cat.nome}</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 10 }}>
              {estado.itens.filter((i: any) => i.categoria_id === cat.id).map((i: any) => <article key={i.id} style={{ background: "#1e293b", borderRadius: 16, padding: 16, minHeight: 132 }}>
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
              <label>Nome da área<input value={area.nome} onChange={(e) => setAreas(areas.map((a: any, i: number) => i === indice ? { ...a, nome: e.target.value } : a))} /></label>
              <label>Primeiro número<input inputMode="numeric" value={area.numero_inicial} onChange={(e) => setAreas(areas.map((a: any, i: number) => i === indice ? { ...a, numero_inicial: e.target.value } : a))} /></label>
              <label>Quantidade de mesas<input inputMode="numeric" value={area.quantidade} onChange={(e) => setAreas(areas.map((a: any, i: number) => i === indice ? { ...a, quantidade: e.target.value } : a))} /></label>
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
              <label>Função<select value={pessoa.papel} onChange={(e) => setPessoa({ ...pessoa, papel: e.target.value })}>{Object.entries(papeis as Record<string, string>).map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}</select></label>
              <label>{pessoa.id ? "Novo PIN, se quiser trocar" : "PIN"}<input inputMode="numeric" type="password" value={pessoa.pin} onChange={(e) => setPessoa({ ...pessoa, pin: e.target.value.replace(/\D/g, "") })} /></label>
              <label>Situação<select value={pessoa.ativo ? "sim" : "nao"} onChange={(e) => setPessoa({ ...pessoa, ativo: e.target.value === "sim" })}><option value="sim">Ativo</option><option value="nao">Desativado</option></select></label>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button onClick={() => agir({ acao: "salvar_usuario", ...pessoa }, "Pessoa salva")}>Salvar pessoa</button>
              <button className="secundario" onClick={() => setPessoa({ id: 0, nome: "", papel: "garcom", pin: "", ativo: true })}>Nova pessoa</button>
            </div>
          </section>
        </>}
      {modalMesaGarcom()}
    </>
  );
}
