"use client";
import { useEffect, useRef, useState } from "react";
import { mascaraIdentificador } from "@/lib/telefone";
import { abrirBotao, aguardandoNome, estadoNome, estaComanda, liberadaMensagem, liberarBotao, nomeComanda, nomeDeComanda, referenciaComanda } from "@/lib/rotulos";
import TelaCozinha from "./telas/cozinha";
import TelaDono from "./telas/dono";
import TelaGarcom from "./telas/garcom";

type Estado = any;
const reais = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const papeis: Record<string, string> = { dono: "Dono", recepcionista: "Recepcionista", cozinha: "Cozinha", garcom: "Garçom" };
const estadosPedido: Record<string, { nome: string; cor: string; fundo: string }> = {
  feito: { nome: "Aguardando preparo", cor: "#fcd34d", fundo: "#451a03" },
  preparo: { nome: "Em preparo", cor: "#c4b5fd", fundo: "#2e1065" },
  finalizado: { nome: "Pronto para entregar", cor: "#6ee7b7", fundo: "#052e22" },
  entregue: { nome: "Entregue", cor: "#9ca3af", fundo: "#1e293b" },
};
const hora = (iso?: string | null) => iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—";
const minutos = (de?: string | null, ate?: string | null) => {
  if (!de) return null;
  const fim = ate ? new Date(ate).getTime() : Date.now();
  return Math.max(0, Math.round((fim - new Date(de).getTime()) / 60000));
};
const lista = (texto: string) => (texto || "").split(",").map((x) => x.trim()).filter(Boolean);
const paraCentavos = (valor: string) => {
  const texto = String(valor || "").trim();
  if (!texto) return 0;
  const numero = Number(texto.includes(",") ? texto.replace(/\./g, "").replace(",", ".") : texto);
  return Number.isFinite(numero) && numero >= 0 ? Math.round(numero * 100) : null;
};
const estadosMesa: Record<string, { nome: string; cor: string; fundo: string }> = {
  livre: { nome: "Livre", cor: "#9ca3af", fundo: "#1e293b" },
  aberta: { nome: "Aberta", cor: "#c4b5fd", fundo: "#2e1065" },
  checkout: { nome: "Checkout · aguardando caixa", cor: "#fdba74", fundo: "#431407" },
  limpeza: { nome: "Aguardando limpeza", cor: "#fde68a", fundo: "#451a03" },
};

const icones: Record<string, string> = {
  operacao: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  financeiro: "M4 20V10M10 20V4M16 20v-8M21 20H3",
  relatorios: "M5 20V6a2 2 0 0 1 2-2h9l4 4v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM9 13h6M9 17h4",
  cardapio: "M6 3v8M3.5 3v4a2.5 2.5 0 0 0 5 0V3M6 11v10M17 3c-1.8 1.6-2.6 4-2.6 6.2 0 1.9.8 2.8 2.6 2.8V21M17 3v18",
  equipe: "M16 19a4 4 0 0 0-8 0M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19 19a3.5 3.5 0 0 0-2.5-3.3M16.5 4.6a3.5 3.5 0 0 1 0 6.3",
  config: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1",
  cozinha: "M4 20h16M5 20a7 7 0 0 1 14 0M12 13V9M9.5 6.5h5",
  caixa: "M3 8h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 8l2-4h14l2 4M7 14h4",
  sair: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l4-4-4-4M14 12H3",
};
function Icone({ nome }: { nome: string }) {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icones[nome] || icones.operacao} /></svg>;
}

export default function Home({ rota = "geral" }: { rota?: string }) {
  const [estado, setEstado] = useState<Estado>(null);
  // F5 nao e logout: a tela de login so aparece depois que o servidor
  // confirma 401. Enquanto confere (ou o servidor esta reiniciando/
  // atualizando), mostra carregando e tenta de novo sozinho.
  const [sessaoConferida, setSessaoConferida] = useState(false);
  // Abertura do caixa: antes de qualquer tela, procura atualizacao.
  // Havendo, baixa e aplica antes de abrir; sem atualizacao, abre direto.
  const [abertura, setAbertura] = useState<"procurando" | "atualizando" | "pronto">(rota === "geral" ? "procurando" : "pronto");
  const [aberturaDetalhe, setAberturaDetalhe] = useState("Procurando atualização…");
  const [aberturaErro, setAberturaErro] = useState("");
  const [pin, setPin] = useState("");
  const [loginModo, setLoginModo] = useState<"senha" | "pin">("senha");
  const [loginUsuario, setLoginUsuario] = useState("");
  const [loginSenha, setLoginSenha] = useState("");
  const [trocaSenhaDono, setTrocaSenhaDono] = useState<any>(null);
  const [novaSenhaDono, setNovaSenhaDono] = useState("");
  const [confirmaSenhaDono, setConfirmaSenhaDono] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [entregasCientes, setEntregasCientes] = useState<string[]>([]);
  const [zoomUi, setZoomUi] = useState(0.75);
  const [telaCheia, setTelaCheia] = useState(false);
  useEffect(() => {
    const guardado = Number(localStorage.getItem("codariafood-zoom") || "");
    const inicial = guardado >= 0.6 && guardado <= 1.25 ? guardado : window.innerWidth >= 1700 ? 1 : 0.75;
    setZoomUi(inicial);
    document.documentElement.style.setProperty("--zoom-ui", String(inicial));
    const aoMudarTelaCheia = () => setTelaCheia(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", aoMudarTelaCheia);
    return () => document.removeEventListener("fullscreenchange", aoMudarTelaCheia);
  }, []);
  const aplicarZoom = (valor: number) => {
    const passos = [0.6, 0.75, 0.9, 1, 1.1, 1.25];
    const novo = passos.reduce((melhor, passo) => Math.abs(passo - valor) < Math.abs(melhor - valor) ? passo : melhor, passos[0]);
    setZoomUi(novo);
    localStorage.setItem("codariafood-zoom", String(novo));
    document.documentElement.style.setProperty("--zoom-ui", String(novo));
  };
  const alternarTelaCheia = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setAviso("Este navegador não deixou entrar em tela cheia agora. Use a tecla F11.");
    }
  };
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(""), 4000);
    return () => clearTimeout(t);
  }, [aviso]);
  useEffect(() => {
    if (!erro) return;
    const t = setTimeout(() => setErro(""), 6000);
    return () => clearTimeout(t);
  }, [erro]);
  useEffect(() => {
    if (rota !== "geral") return;
    let cancelado = false;
    (async () => {
      try {
        const r = await fetch("/api/atualizacao?abertura=1", { signal: AbortSignal.timeout(30000) });
        const d = await r.json().catch(() => ({}));
        if (cancelado) return;
        if (d?.abertura?.estado !== "atualizando") { setAbertura("pronto"); return; }
        setAbertura("atualizando");
        setAberturaDetalhe(d.abertura.detalhe || "Baixando e aplicando a atualização antes de abrir. Mesas, pedidos e login ficam guardados.");
        const buildNovo = String(d.abertura.build_novo || "");
        const limite = Date.now() + 5 * 60 * 1000;
        while (!cancelado && Date.now() < limite) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          try {
            const login = await fetch("/api/login", { signal: AbortSignal.timeout(3000) });
            const dadosLogin = await login.json().catch(() => ({}));
            if (login.ok && buildNovo && String(dadosLogin.build_id || "") === buildNovo) {
              // Versao nova no ar: recarrega para a abertura enviar os
              // logs do primeiro inicio e so entao abrir o sistema.
              location.reload();
              return;
            }
          } catch { }
        }
        if (!cancelado) setAberturaErro("A atualização está demorando mais que o normal. O sistema pode abrir na versão atual; a atualização continua e entra na próxima abertura.");
      } catch {
        if (!cancelado) setAbertura("pronto");
      }
    })();
    return () => { cancelado = true; };
  }, []);
  const [areas, setAreas] = useState<any[]>([]);
  const [config, setConfigEstado] = useState<any>({});
  const configRef = useRef<any>({});
  const configServidorRef = useRef<any>({});
  function setConfig(valor: any) {
    configRef.current = typeof valor === "function" ? valor(configRef.current) : valor;
    setConfigEstado(configRef.current);
  }
  const [item, setItem] = useState<any>({ id: 0, categoria_id: "", nome: "", preco: "", opcionais: "", retiradas: "", estoque_quantidade: "", estoque_minimo: "" });
  const [categoria, setCategoria] = useState("");
  const [pessoa, setPessoa] = useState<any>({ id: 0, nome: "", papel: "garcom", pin: "", login: "", senha: "", ativo: true });
  const [aba, setAba] = useState("operacao");
  const [configSecao, setConfigSecao] = useState("restaurante");
  const [abrirCopiaNuvem, setAbrirCopiaNuvem] = useState(0);
  const [mesaSelecionada, setMesaSelecionada] = useState<number | null>(null);
  const [pedidoSelecionado, setPedidoSelecionado] = useState<number | null>(null);
  const [numeroDigitado, setNumeroDigitado] = useState("");
  const [checkoutGarcom, setCheckoutGarcom] = useState<any>(null);
  const [rascunho, setRascunho] = useState<any[]>([]);
  const [itemMontando, setItemMontando] = useState<any>(null);
  const [categoriaSelecionada, setCategoriaSelecionada] = useState<number | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const [filaOffline, setFilaOffline] = useState<any[]>([]);
  const [semConexao, setSemConexao] = useState(false);
  const [alarmeSilenciado, setAlarmeSilenciado] = useState(false);
  const [comandaQr, setComandaQr] = useState<any>(null);
  const [checkoutPdv, setCheckoutPdv] = useState<any>(null);
  const [modalCartaoAberto, setModalCartaoAberto] = useState(false);
  const [novoPedidoPdvAberto, setNovoPedidoPdvAberto] = useState(false);
  const [mostrarPinsPadrao, setMostrarPinsPadrao] = useState(false);
  const [modoDemo, setModoDemo] = useState(false);
  const [acessoGarcom, setAcessoGarcom] = useState("texto_senha");
  const [pinModal, setPinModal] = useState<any>(null);
  const pinAcaoRef = useRef<any>(null);
  const [impressao, setImpressao] = useState<any>(null);
  const [recibo, setRecibo] = useState<any>(null);
  const [primeiroUsoAberto, setPrimeiroUsoAberto] = useState<boolean | null>(null);
  const [primeiroUsoPasso, setPrimeiroUsoPasso] = useState(0);
  const [primeiroUso, setPrimeiroUso] = useState<any>({ nome: "", internas: "20", externas: "15", itemNome: "", itemPreco: "", itemCategoria: "", itemCategoriaNova: "", donoNome: "", donoLogin: "", donoSenha: "", donoPin: "" });
  const primeiroUsoPreenchidoRef = useRef(false);
  useEffect(() => {
    if (!estado || estado.usuario?.papel !== "dono" || estado.config.primeiro_uso_concluido === "sim" || primeiroUsoPreenchidoRef.current) return;
    primeiroUsoPreenchidoRef.current = true;
    const dono = estado.usuarios?.find((u: any) => u.id === estado.usuario.id);
    setPrimeiroUso({ nome: estado.config.nome_estabelecimento === "CodariaFood" ? "" : estado.config.nome_estabelecimento || "", internas: String(estado.areas.find((a: any) => a.nome === "Interna")?.quantidade ?? 20), externas: String(estado.areas.find((a: any) => a.nome === "Externa")?.quantidade ?? 15), itemNome: "", itemPreco: "", itemCategoria: estado.categorias[0]?.id || "", itemCategoriaNova: "", donoNome: dono?.nome === "Dono" ? "" : dono?.nome || "", donoLogin: dono?.login || "", donoSenha: "", donoPin: "" });
  }, [estado]);
  const sincronizandoRef = useRef(false);
  const confirmacaoConexaoRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const semConexaoDesdeRef = useRef(0);
  const semConexaoRef = useRef(false);
  const credencialFilaRef = useRef<any>(null);
  const filaRef = useRef<any[]>([]);
  const estadoRef = useRef<Estado>(null);
  estadoRef.current = estado;
  const audioRef = useRef<any>(null);
  const ultimoSomRef = useRef("");
  const arquivoCozinhaRef = useRef<Promise<string | null> | null>(null);
  const ultimoToqueNovoRef = useRef(0);
  const [pedidosSilenciados, setPedidosSilenciados] = useState<number[]>([]);
  async function armarAudio() {
    try {
      if (!audioRef.current) audioRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      if (audioRef.current.state === "suspended") await audioRef.current.resume().catch(() => { });
      return audioRef.current;
    } catch { return null; }
  }
  function arquivoSomCozinha() {
    if (!arquivoCozinhaRef.current) {
      arquivoCozinhaRef.current = (async () => {
        for (const caminho of ["/sons/cozinha.mp3", "/sons/cozinha.wav"]) {
          try {
            const r = await fetch(caminho, { method: "HEAD" });
            if (r.ok && !(r.headers.get("content-type") || "").includes("text/html")) return caminho;
          } catch { }
        }
        return null;
      })();
    }
    return arquivoCozinhaRef.current;
  }
  async function tocarSom(tipo: "novo" | "pronto", chave: string, intensidade = "normal") {
    if (ultimoSomRef.current === chave) return;
    if (tipo === "novo" && Date.now() - ultimoToqueNovoRef.current < 1500) return;
    try {
      if (tipo === "novo") {
        const arquivo = await arquivoSomCozinha();
        if (arquivo) {
          const audio = new Audio(arquivo);
          audio.volume = 1;
          await audio.play();
          ultimoSomRef.current = chave;
          ultimoToqueNovoRef.current = Date.now();
          return;
        }
      }
      let ctx = await armarAudio();
      for (let tentativa = 0; ctx && ctx.state !== "running" && tentativa < 20; tentativa++) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        ctx = await armarAudio();
      }
      if (!ctx || ctx.state !== "running") return;
      ultimoSomRef.current = chave;
      if (tipo === "novo") ultimoToqueNovoRef.current = Date.now();
      const forte = tipo === "novo" && intensidade !== "normal";
      const notas = forte ? [988, 1175, 1318] : tipo === "novo" ? [659, 659] : [880, 1175];
      notas.forEach((frequencia, indice) => {
        const inicio = ctx.currentTime + indice * (forte ? 0.28 : 0.22);
        const osc = ctx.createOscillator();
        const ganho = ctx.createGain();
        osc.type = forte ? "square" : "sine";
        osc.frequency.value = frequencia;
        ganho.gain.setValueAtTime(0.0001, inicio);
        ganho.gain.exponentialRampToValueAtTime(forte ? 0.5 : 0.22, inicio + 0.02);
        ganho.gain.exponentialRampToValueAtTime(0.0001, inicio + (forte ? 0.26 : 0.2));
        osc.connect(ganho);
        ganho.connect(ctx.destination);
        osc.start(inicio);
        osc.stop(inicio + (forte ? 0.28 : 0.22));
      });
    } catch { }
  }
  const pendentesCozinha = estado?.usuario?.papel === "cozinha" ? estado.pedidos.filter((p: any) => p.estado === "feito" && !pedidosSilenciados.includes(p.id)) : [];
  const avisoCozinhaAtivo = pendentesCozinha.length > 0 && estado?.config?.som_cozinha_novo !== "nao" && (estado?.config?.som_cozinha_intensidade || "forte_repetindo") === "forte_repetindo";
  function silenciarSomCozinha() {
    if (!estado) return;
    setPedidosSilenciados(estado.pedidos.filter((p: any) => p.estado === "feito").map((p: any) => p.id));
  }
  useEffect(() => {
    if (!avisoCozinhaAtivo) return;
    const repetir = () => tocarSom("novo", `cozinha-repetindo:${Date.now()}`, "forte_repetindo");
    repetir();
    const t = setInterval(repetir, 4000);
    return () => clearInterval(t);
  }, [avisoCozinhaAtivo, pendentesCozinha.map((p: any) => p.id).join(",")]);
  useEffect(() => {
    const armar = () => armarAudio();
    window.addEventListener("pointerdown", armar);
    window.addEventListener("keydown", armar);
    return () => { window.removeEventListener("pointerdown", armar); window.removeEventListener("keydown", armar); };
  }, []);

  const chaveSessao = `codariafood_sessao_${rota}`;
  function notificarPronto() {
    const capacitor = (window as any).Capacitor;
    const notificacoes = capacitor?.Plugins?.LocalNotifications;
    if (notificacoes) {
      notificacoes.schedule({ notifications: [{ id: Date.now() % 2147483647, title: "CodariaFood", body: "Pedido pronto na cozinha", schedule: { at: new Date(Date.now() + 100) } }] }).catch(() => { });
      return;
    }
    if ("Notification" in window && Notification.permission === "granted") new Notification("CodariaFood", { body: "Pedido pronto na cozinha" });
  }
  async function abrirCozinha() {
    const janela = window.open("about:blank", "codariafood-cozinha");
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json", ...cabecalhos() }, body: JSON.stringify({ abrir_cozinha: true }) });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok || !dados.token) {
      janela?.close();
      setErro(dados.erro || "Não foi possível abrir a cozinha");
      return;
    }
    const endereco = `${dados.caminho || "/cozinha"}#token=${encodeURIComponent(dados.token)}`;
    if (janela) janela.location.href = endereco;
    else window.open(endereco, "codariafood-cozinha");
    setAviso("Cozinha aberta na outra janela, sem pedir PIN");
  }
  useEffect(() => {
    if (rota !== "cozinha-monitor") return;
    const encerrar = () => {
      const token = sessionStorage.getItem(chaveSessao);
      if (token) fetch("/api/login", { method: "DELETE", headers: { Authorization: `Bearer ${token}` }, keepalive: true }).catch(() => { });
    };
    window.addEventListener("beforeunload", encerrar);
    return () => window.removeEventListener("beforeunload", encerrar);
  }, [rota]);
  function cabecalhos() {
    const token = localStorage.getItem(chaveSessao) || sessionStorage.getItem(chaveSessao) || "";
    return { "x-codariafood-rota": rota, ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  }
  function ehCaixaLocal() {
    return typeof window !== "undefined" && ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
  }
  function mensagemSemResposta(salvarUsuario = false) {
    if (ehCaixaLocal()) return salvarUsuario
      ? "O servidor local deste caixa demorou ou não respondeu ao salvar a pessoa. Aguarde alguns segundos, confira em Equipe se ela já foi criada e só tente de novo se não estiver na lista, para não duplicar. Se continuar, veja data/codariafood.log."
      : "O servidor local deste caixa demorou ou não respondeu. Aguarde alguns segundos e tente de novo; se continuar, veja data/codariafood.log.";
    return salvarUsuario
      ? "Sem conexão com o servidor do caixa ao salvar a pessoa. Confira o Wi-Fi do estabelecimento, aguarde e confira em Equipe se ela já foi criada antes de tentar de novo, para não duplicar."
      : "Sem conexão com o servidor do caixa. Confira o Wi-Fi do estabelecimento.";
  }
  function timeoutAcao(acao: string) {
    const administrativa = /^(salvar_|excluir_|backup_agora|sincronizar_agora|restaurar_nuvem|restaurar_tabelas_nuvem|pagamentos_|vincular_tablet|desvincular_tablet|pagar_despesa|marcar_repasse_pago|movimentar_caixa|abrir_turno|fechar_turno)/.test(acao || "");
    return administrativa ? 30000 : 8000;
  }
  function registrarLogSessao(tipo: string, mensagem: string, contexto: Record<string, unknown> = {}) {
    fetch("/api/logs-garcom", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventos: [{ nivel: "aviso", tipo, mensagem, contexto: { papel: estadoRef.current?.usuario?.papel || "", rota, ...contexto } }] }) }).catch(() => { });
  }
  function marcarSemConexao() {
    if (!semConexaoRef.current) semConexaoDesdeRef.current = Date.now();
    semConexaoRef.current = true;
    setSemConexao(true);
  }
  function marcarConexaoVoltou() {
    if (semConexaoRef.current && estadoRef.current) {
      const segundos = Math.max(1, Math.round((Date.now() - semConexaoDesdeRef.current) / 1000));
      registrarLogSessao("conexao_recuperada", `Servidor do caixa voltou a responder apos ${segundos}s sem resposta; tela recuperou sozinha, sem fechar nem logar de novo`, { segundos_sem_resposta: segundos });
    }
    semConexaoRef.current = false;
    semConexaoDesdeRef.current = 0;
    setSemConexao(false);
  }
  async function carregar(tentativa401 = 0): Promise<"ok" | "sem-sessao" | "indisponivel"> {
    try {
      const r = await fetch("/api/estado", { headers: cabecalhos(), signal: AbortSignal.timeout(8000) });
      if (r.status === 401) {
        // Um 401 isolado nao desloga: servidor reiniciando, troca de
        // instancia ou cookie de outra instalacao derrubava a sessao no
        // meio das configuracoes/operacao. Reconfere algumas vezes e so
        // pede senha se continuar 401; o ocorrido vai para os logs.
        if (estadoRef.current && tentativa401 < 3) {
          if (tentativa401 === 0) registrarLogSessao("sessao_401_reconferindo", "Servidor respondeu 401 com a sessao em uso; reconferindo antes de pedir senha de novo");
          await new Promise((resolve) => setTimeout(resolve, 2000));
          return carregar(tentativa401 + 1);
        }
        if (estadoRef.current) registrarLogSessao("sessao_caiu", "Sessao caiu de verdade: 401 confirmado apos reconferencias, pedindo senha de novo");
        setEstado(null);
        setSessaoConferida(true);
        return "sem-sessao";
      }
      if (!r.ok) {
        marcarSemConexao();
        return "indisponivel";
      }
      marcarConexaoVoltou();
      setSessaoConferida(true);
      aplicar(await r.json());
      return "ok";
    } catch {
      marcarSemConexao();
      return "indisponivel";
    }
  }
  function aplicar(dados: Estado) {
    if (dados?.sessao_token) {
      if (sessionStorage.getItem(chaveSessao)) sessionStorage.setItem(chaveSessao, dados.sessao_token);
      else localStorage.setItem(chaveSessao, dados.sessao_token);
    }
    setEstado(dados);
    setAreas(dados.areas);
    const configServidor = dados.config || {};
    const mesclada = { ...configServidor };
    for (const [chave, valor] of Object.entries(configRef.current || {})) {
      if (String(valor ?? "") !== String(configServidorRef.current?.[chave] ?? "")) mesclada[chave] = valor;
    }
    configServidorRef.current = configServidor;
    setConfig(mesclada);
    if (!item.categoria_id && dados.categorias[0]) setItem((atual: any) => ({ ...atual, categoria_id: dados.categorias[0].id }));
  }
  useEffect(() => {
    // Caixa tem um endereco so: localhost. Abrir por 127.0.0.1 criava outro
    // pote de cookie e parecia logout. Aparelho da rede (IP do Wi-Fi) nao
    // entra aqui, so o proprio caixa.
    if (["127.0.0.1", "::1"].includes(location.hostname)) {
      location.replace(`http://localhost:${location.port || "3100"}${location.pathname}${location.search}${location.hash}`);
      return;
    }
    if (rota === "cozinha-monitor" && location.hash.startsWith("#token=")) {
      sessionStorage.setItem(chaveSessao, decodeURIComponent(location.hash.slice(7)));
      history.replaceState(null, "", location.pathname);
    }
    let cancelado = false;
    (async () => {
      for (let tentativa = 0; !cancelado; tentativa++) {
        const resultado = await carregar();
        if (resultado !== "indisponivel") break;
        await new Promise((resolve) => setTimeout(resolve, Math.min(5000, 700 * (tentativa + 1))));
      }
    })();
    setLoginUsuario(localStorage.getItem("codariafood_usuario_login") || "");
    fetch("/api/login").then((r) => r.json()).then((d) => { setMostrarPinsPadrao(Boolean(d.mostrar_pins_padrao)); setModoDemo(Boolean(d.modo_demo)); setAcessoGarcom(d.acesso_garcom || "texto_senha"); setLoginModo(d.modo_demo ? "pin" : "senha"); }).catch(() => {});
    return () => { cancelado = true; };
  }, []);
  useEffect(() => {
    const t = setInterval(() => { carregar(); }, 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    // Banner de servidor sem resposta: reconfere a cada 2s e some sozinho
    // quando o caixa voltar (pos-atualizacao/reinicio), sem F5, sem fechar
    // a janela e sem pedir login de novo.
    if (!semConexao) return;
    const t = setInterval(() => { carregar(); }, 2000);
    return () => clearInterval(t);
  }, [semConexao]);
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!estado) return;
    const fonte = new EventSource(`/api/eventos?rota=${rota}&token=${encodeURIComponent(localStorage.getItem(chaveSessao) || sessionStorage.getItem(chaveSessao) || "")}`);
    fonte.onopen = () => {
      if (confirmacaoConexaoRef.current) clearTimeout(confirmacaoConexaoRef.current);
      confirmacaoConexaoRef.current = null;
      setSemConexao(false);
    };
    fonte.onerror = () => {
      if (confirmacaoConexaoRef.current) return;
      confirmacaoConexaoRef.current = setTimeout(() => {
        confirmacaoConexaoRef.current = null;
        carregar();
      }, 2500);
    };
    fonte.onmessage = (evento) => {
      if (confirmacaoConexaoRef.current) clearTimeout(confirmacaoConexaoRef.current);
      confirmacaoConexaoRef.current = null;
      setSemConexao(false);
      const dados = JSON.parse(evento.data);
      if (dados.tipo === "pulso" || dados.tipo === "conectado") return;
      const atual = estadoRef.current;
      if ((dados.tipo === "finalizar_pedido" || dados.tipo === "criar_pedido_sem_cozinha") && atual && atual.usuario.papel !== "cozinha") {
        const ehGarcom = atual.usuario.papel === "garcom";
        const somLigado = ehGarcom ? atual.config.som_pronto_garcom !== "nao" : atual.config.som_pronto_pdv !== "nao";
        setAviso("Pedido pronto na cozinha");
        if (somLigado) tocarSom("pronto", `${dados.tipo}:${dados.detalhe}:${dados.em}`);
        notificarPronto();
      }
      if (dados.tipo === "mesa_fechada_self_service" && atual && ["dono", "recepcionista"].includes(atual.usuario.papel)) {
        setAlarmeSilenciado(false);
        setAviso("Mesa fechada pelo cliente no tablet: aguardando pagamento no PDV");
        tocarSom("novo", `${dados.tipo}:${dados.detalhe}:${dados.em}`, "forte_repetindo");
      }
      if (dados.tipo === "chamado_garcom" && atual && atual.usuario.papel !== "cozinha") {
        setAviso("Cliente chamou o garçom pelo tablet da mesa");
        tocarSom("pronto", `${dados.tipo}:${dados.detalhe}:${dados.em}`);
      }
      if (dados.tipo === "criar_pedido" && atual?.usuario.papel === "cozinha") {
        setAviso("Novo pedido na fila");
        if (atual.config.som_cozinha_novo !== "nao") tocarSom("novo", `${dados.tipo}:${dados.detalhe}:${dados.em}`, atual.config.som_cozinha_intensidade || "forte_repetindo");
      }
      carregar();
    };
    return () => {
      if (confirmacaoConexaoRef.current) clearTimeout(confirmacaoConexaoRef.current);
      confirmacaoConexaoRef.current = null;
      fonte.close();
    };
  }, [Boolean(estado)]);

  useEffect(() => {
    if (!estado || alarmeSilenciado) return;
    if (!["dono", "recepcionista"].includes(estado.usuario.papel)) return;
    if (!estado.mesas.some((mesa: any) => mesa.aguardando_pagamento_pdv === 1)) return;
    const repetir = setInterval(() => tocarSom("novo", `pdv-aguardando:${Date.now()}`, "forte"), 15000);
    return () => clearInterval(repetir);
  }, [estado, alarmeSilenciado]);

  async function entrar() {
    setErro("");
    const corpoLogin = loginModo === "senha" ? { usuario: loginUsuario, senha: loginSenha, rota } : { pin, rota };
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpoLogin) });
    const dados = await r.json();
    if (!r.ok) return setErro(dados.erro || "Não foi possível entrar");
    if (dados.precisa_trocar_senha) {
      setTrocaSenhaDono({ email: dados.email, nome: dados.nome, senhaAtual: loginSenha });
      setNovaSenhaDono("");
      setConfirmaSenhaDono("");
      return;
    }
    setPin("");
    setLoginSenha("");
    if (dados.token) localStorage.setItem(chaveSessao, dados.token);
    if (loginUsuario) localStorage.setItem("codariafood_usuario_login", loginUsuario);
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => { });
    (window as any).Capacitor?.Plugins?.LocalNotifications?.requestPermissions?.().catch(() => { });
    carregar();
  }
  async function trocarSenhaInicialDono() {
    setErro("");
    if (novaSenhaDono.length < 6) return setErro("A nova senha precisa ter pelo menos 6 caracteres");
    if (novaSenhaDono !== confirmaSenhaDono) return setErro("A confirmação não confere com a nova senha");
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rota, trocar_senha_dono: { email: trocaSenhaDono.email, senha_atual: trocaSenhaDono.senhaAtual, nova_senha: novaSenhaDono } }) });
    const dados = await r.json();
    if (!r.ok) return setErro(dados.erro || "Não foi possível trocar a senha");
    setTrocaSenhaDono(null);
    setLoginSenha("");
    setNovaSenhaDono("");
    setConfirmaSenhaDono("");
    if (dados.token) localStorage.setItem(chaveSessao, dados.token);
    if (loginUsuario) localStorage.setItem("codariafood_usuario_login", loginUsuario);
    carregar();
  }
  function pedirPin(titulo: string, descricao: string, executar: (identificacao: any) => Promise<any>) {
    return new Promise<any>((resolve) => {
      pinAcaoRef.current = { executar, resolve };
      setPinModal({ titulo, descricao, pin: "", login: "", senha: "", erro: "", enviando: false });
    });
  }
  async function confirmarPinModal() {
    if (!pinModal || !pinAcaoRef.current || pinModal.enviando) return;
    if (modoDemo && pinModal.pin.length < 4) { setPinModal({ ...pinModal, erro: "Digite seu PIN completo" }); return; }
    if (!modoDemo && (!pinModal.login.trim() || !pinModal.senha)) { setPinModal({ ...pinModal, erro: "Informe seu usuário e senha de garçom" }); return; }
    setPinModal({ ...pinModal, enviando: true, erro: "" });
    const resultado = await pinAcaoRef.current.executar(modoDemo ? { pin_garcom: pinModal.pin } : { login_garcom: pinModal.login.trim(), senha_garcom: pinModal.senha });
    if (resultado?.erro) { setPinModal((atual: any) => atual ? { ...atual, pin: "", enviando: false, erro: resultado.erro } : atual); return; }
    const resolve = pinAcaoRef.current.resolve;
    pinAcaoRef.current = null;
    setPinModal(null);
    resolve(resultado?.dados ?? resultado);
  }
  function cancelarPinModal() {
    const resolve = pinAcaoRef.current?.resolve;
    pinAcaoRef.current = null;
    setPinModal(null);
    if (resolve) resolve(null);
  }
  async function sair() {
    const token = localStorage.getItem(chaveSessao) || sessionStorage.getItem(chaveSessao);
    await fetch("/api/login", { method: "DELETE", headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => { });
    localStorage.removeItem(chaveSessao);
    sessionStorage.removeItem(chaveSessao);
    setEstado(null);
    setAba("operacao");
    setCheckoutPdv(null);
    setMesaSelecionada(null);
    setPedidoSelecionado(null);
    setRascunho([]);
  }
  async function encerrarSistema() {
    const abertas = (estado?.mesas || []).filter((mesa: any) => mesa.estado !== "livre").length;
    const aviso = abertas > 0 ? `Há ${abertas} mesa(s)/comanda(s) aberta(s). Encerrar fecha o sistema para todos neste computador; os dados ficam guardados e voltam ao abrir pelo atalho. Encerrar mesmo assim?` : "Encerrar o CodariaFood neste computador? Fecha o servidor e a janela para todos. Para voltar, abra pelo atalho.";
    if (!window.confirm(aviso)) return;
    try {
      const resposta = await fetch("/api/encerrar", { method: "POST" });
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok) { setErro(dados.erro || "Não consegui encerrar agora."); return; }
    } catch { }
    document.body.innerHTML = "<main style=\"display:grid;place-items:center;height:100vh;font-family:system-ui\"><div style=\"text-align:center\"><h1>CodariaFood encerrado</h1><p>Pode fechar esta janela. Para voltar, abra pelo atalho.</p></div></main>";
    setTimeout(() => window.close(), 700);
  }
  async function agirResultado(corpo: any, mensagem: string, silencioso = false) {
    if (!silencioso) setErro("");
    if (corpo?.acao === "salvar_config" && corpo.config && typeof corpo.config === "object") {
      const base = configServidorRef.current || {};
      const alterada: Record<string, unknown> = {};
      for (const [chave, valor] of Object.entries(corpo.config)) {
        if (!(chave in base) ? String(valor ?? "") !== "" : String(valor ?? "") !== String(base[chave] ?? "")) alterada[chave] = valor;
      }
      corpo = { ...corpo, config: alterada };
    }
    const usuariosAntes = new Set<number>((estadoRef.current?.usuarios || []).map((u: any) => u.id));
    let r: Response;
    try {
      r = await fetch("/api/acoes", { method: "POST", headers: { "Content-Type": "application/json", ...cabecalhos() }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(timeoutAcao(corpo?.acao)) });
      setSemConexao(false);
    } catch {
      if (corpo?.acao === "salvar_usuario") {
        try {
          const reconsulta = await fetch("/api/estado", { headers: cabecalhos(), signal: AbortSignal.timeout(15000) });
          if (reconsulta.ok) {
            const dados = await reconsulta.json();
            setSemConexao(false);
            const login = String(corpo.login || "").trim().toLowerCase();
            const salva = (dados.usuarios || []).some((u: any) => corpo.id > 0
              ? u.id === corpo.id && u.nome === corpo.nome && u.papel === corpo.papel && Boolean(u.ativo) === (corpo.ativo !== false)
              : !usuariosAntes.has(u.id) && u.nome === corpo.nome && u.papel === corpo.papel && (!login || String(u.login || "").toLowerCase() === login));
            aplicar(dados);
            if (salva) {
              setAviso(mensagem);
              return { dados };
            }
            const erroRede = ehCaixaLocal()
              ? "O servidor local deste caixa demorou para responder e a pessoa não apareceu na lista ao conferir. Confira em Equipe antes de tentar de novo, para não duplicar."
              : "A conexão com o caixa falhou ao salvar e a pessoa não apareceu na lista ao conferir. Confira o Wi-Fi e a lista em Equipe antes de tentar de novo, para não duplicar.";
            if (!silencioso) setErro(erroRede);
            return { erro: erroRede };
          }
        } catch { }
      }
      setSemConexao(true);
      if (corpo?.acao === "abrir_mesa" && corpo?.numero && estadoRef.current?.usuario?.papel === "garcom") {
        const clienteUuid = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        guardarFila([...filaRef.current, { tipo: "abrir_mesa", cliente_uuid: clienteUuid, numero: corpo.numero, itens: [], feito_em: new Date().toISOString(), garcom_nome: estadoRef.current?.usuario?.nome || "", pin_garcom: corpo.pin_garcom || undefined, login_garcom: corpo.login_garcom || undefined }]);
        setEstado((atual: any) => atual ? { ...atual, mesas: atual.mesas.map((mesa: any) => mesa.numero === corpo.numero ? { ...mesa, estado: "aberta", aberta_em: new Date().toISOString(), aberta_por_nome: estadoRef.current?.usuario?.nome || "" } : mesa) } : atual);
        setAviso(`Sem conexão: ${nomeComanda(corpo.numero)} aberta neste aparelho e aguardando envio. O caixa e a cozinha ainda não sabem.`);
        return { dados: { offline: true } };
      }
      const erroRede = mensagemSemResposta(corpo?.acao === "salvar_usuario");
      if (!silencioso) setErro(erroRede);
      return { erro: erroRede };
    }
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) {
      const mensagemErro = dados.erro || "Erro ao salvar";
      if (!silencioso) setErro(mensagemErro);
      return { erro: mensagemErro };
    }
    aplicar(dados);
    setAviso(mensagem);
    return { dados };
  }
  async function agir(corpo: any, mensagem: string) {
    const resultado = await agirResultado(corpo, mensagem);
    return resultado.dados || null;
  }
  async function acaoGarcom(corpo: any, mensagem: string, tituloPin = "Quem está fazendo isso?") {
    if (estadoRef.current?.usuario?.metodo !== "ponto_fixo") return agir(corpo, mensagem);
    return pedirPin(tituloPin, modoDemo ? "Digite seu PIN para o sistema saber quem fez. O painel continua aberto para o próximo." : "Informe seu usuário e senha de garçom para o sistema saber quem fez. O painel continua aberto para o próximo.", (identificacao) => agirResultado({ ...corpo, ...identificacao }, mensagem, true));
  }
  const chaveFila = () => `codariafood_fila_${estadoRef.current?.usuario?.id || "sem-login"}`;
  function guardarFila(fila: any[]) {
    filaRef.current = fila;
    setFilaOffline(fila);
    try {
      localStorage.setItem(chaveFila(), JSON.stringify(fila));
    } catch { }
  }
  async function sincronizarFila() {
    if (sincronizandoRef.current || !estadoRef.current) return;
    const pendentes = filaRef.current.filter((item) => !item.erro);
    if (pendentes.length === 0) return;
    sincronizandoRef.current = true;
    try {
      for (const item of pendentes) {
        let r: Response;
        try {
          const identificacaoSync = item.pin_garcom ? { pin_garcom: item.pin_garcom } : item.login_garcom ? { login_garcom: item.login_garcom, senha_garcom: credencialFilaRef.current?.login_garcom === item.login_garcom ? credencialFilaRef.current.senha_garcom : undefined } : {};
          if (item.login_garcom && !identificacaoSync.senha_garcom) continue;
          const corpoSync = item.tipo === "abrir_mesa"
            ? { acao: "abrir_mesa", numero: item.numero, ...identificacaoSync }
            : { acao: "criar_pedido", numero: item.numero, itens: item.itens, cliente_uuid: item.cliente_uuid, feito_em: item.feito_em, da_fila_offline: true, ...identificacaoSync };
          r = await fetch("/api/acoes", { method: "POST", headers: { "Content-Type": "application/json", ...cabecalhos() }, body: JSON.stringify(corpoSync), signal: AbortSignal.timeout(8000) });
          setSemConexao(false);
        } catch {
          setSemConexao(true);
          return;
        }
        const dados = await r.json().catch(() => ({}));
        if (r.ok || (item.tipo === "abrir_mesa" && String(dados.erro || "").includes("já está aberta"))) {
          guardarFila(filaRef.current.filter((atual) => atual.cliente_uuid !== item.cliente_uuid));
          if (r.ok) aplicar(dados);
          setAviso(item.tipo === "abrir_mesa"
            ? `${nomeComanda(item.numero)} sincronizada com o caixa`
            : dados.conflito
              ? `Pedido ${referenciaComanda(item.numero)} chegou ao caixa, mas caiu para decisão do caixa: ${dados.motivo_conflito || "a comanda mudou no meio-tempo"}. A cozinha ainda não recebeu.`
              : `Pedido ${referenciaComanda(item.numero)} sincronizado e enviado para a cozinha`);
        } else {
          guardarFila(filaRef.current.map((atual) => atual.cliente_uuid === item.cliente_uuid ? { ...atual, erro: dados.erro || "O servidor recusou este pedido" } : atual));
        }
      }
    } finally {
      sincronizandoRef.current = false;
    }
  }
  async function enviarPedido(numero: number, itens: any[], identificacao?: any) {
    const clienteUuid = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const feitoEm = new Date().toISOString();
    setErro("");
    try {
      const r = await fetch("/api/acoes", { method: "POST", headers: { "Content-Type": "application/json", ...cabecalhos() }, body: JSON.stringify({ acao: "criar_pedido", numero, itens, cliente_uuid: clienteUuid, feito_em: feitoEm, ...(identificacao || {}) }), signal: AbortSignal.timeout(8000) });
      setSemConexao(false);
      const dados = await r.json().catch(() => ({}));
      if (!r.ok) {
        const mensagemErro = dados.erro || "Erro ao enviar o pedido";
        if (!identificacao) setErro(mensagemErro);
        return { erro: mensagemErro };
      }
      aplicar(dados);
      setAviso(`Pedido ${referenciaComanda(numero)} enviado para a cozinha`);
      return { dados };
    } catch {
      setSemConexao(true);
      const item = { cliente_uuid: clienteUuid, numero, itens, feito_em: feitoEm, garcom_nome: identificacao ? "garçom do ponto fixo" : estadoRef.current?.usuario?.nome || "", pin_garcom: identificacao?.pin_garcom || undefined, login_garcom: identificacao?.login_garcom || undefined };
      guardarFila([...filaRef.current, item]);
      setAviso(`Sem conexão: pedido ${referenciaComanda(numero)} aguardando envio. A cozinha ainda não recebeu.`);
      return { dados: { offline: true } };
    }
  }
  async function confirmarPedido(numero: number, itens: any[]) {
    if (estadoRef.current?.usuario?.metodo === "ponto_fixo") {
      return pedirPin("Quem está lançando este pedido?", modoDemo ? `Digite seu PIN para confirmar o pedido ${referenciaComanda(numero)}. O pedido fica no seu nome e o painel continua aberto.` : `Informe seu usuário e senha de garçom para confirmar o pedido ${referenciaComanda(numero)}. O pedido fica no seu nome e o painel continua aberto.`, (identificacao) => enviarPedido(numero, itens, identificacao));
    }
    const resultado = await enviarPedido(numero, itens);
    return resultado.dados || null;
  }
  async function mostrarComanda(numero: number, regenerar = false) {
    const dados = await agir({ acao: regenerar ? "regenerar_comanda" : "mostrar_comanda", numero, origem: window.location.origin }, regenerar ? `Novo QR ${referenciaComanda(numero)} gerado; o anterior não vale mais` : `Comanda digital ${referenciaComanda(numero)}`);
    if (dados?.comanda) setComandaQr(dados.comanda);
  }
  useEffect(() => {
    if (!estado?.usuario?.id) return;
    try {
      const guardada = JSON.parse(localStorage.getItem(`codariafood_fila_${estado.usuario.id}`) || "[]");
      if (Array.isArray(guardada)) {
        filaRef.current = guardada;
        setFilaOffline(guardada);
      }
    } catch { }
  }, [estado?.usuario?.id]);
  useEffect(() => {
    if (!estado) return;
    const tentar = () => { sincronizarFila(); };
    const intervalo = setInterval(tentar, 5000);
    window.addEventListener("online", tentar);
    tentar();
    return () => {
      clearInterval(intervalo);
      window.removeEventListener("online", tentar);
    };
  }, [Boolean(estado)]);

  const papel = estado?.usuario.papel;
  useEffect(() => {
    if (!estado || papel === "garcom") return;
    function tecla(e: KeyboardEvent) {
      if (recibo) {
        if (e.key === "Enter" || e.key === "Escape") setRecibo(null);
        return;
      }
      if (novoPedidoPdvAberto) {
        if (e.key === "Escape") { setNovoPedidoPdvAberto(false); setRascunho([]); setItemMontando(null); }
        return;
      }
      if (checkoutPdv) {
        const focarAposForma = (forma: string) => {
          window.setTimeout(() => document.getElementById(forma === "dinheiro" ? "checkout-recebido" : "checkout-valor-forma")?.focus(), 0);
        };
        if (modalCartaoAberto) {
          if (e.key === "1") { setCheckoutPdv({ ...checkoutPdv, forma: "cartao_credito" }); setModalCartaoAberto(false); focarAposForma("cartao_credito"); }
          else if (e.key === "2") { setCheckoutPdv({ ...checkoutPdv, forma: "cartao_debito" }); setModalCartaoAberto(false); focarAposForma("cartao_debito"); }
          else if (e.key === "Escape") setModalCartaoAberto(false);
          else if (e.key === "Tab") {
            e.preventDefault();
            const botoes = Array.from(document.querySelectorAll<HTMLElement>("[data-modal-cartao] button:not([disabled])"));
            const atual = botoes.indexOf(document.activeElement as HTMLElement);
            const proximo = atual < 0 ? 0 : (atual + (e.shiftKey ? -1 : 1) + botoes.length) % botoes.length;
            botoes[proximo]?.focus();
          }
          return;
        }
        if (e.key === "Escape") { fecharCheckoutPdv(); return; }
        const alvoCheckout = e.target as HTMLElement;
        if (e.key === "Tab") {
          e.preventDefault();
          const focaveis = Array.from(document.querySelectorAll<HTMLElement>(".checkout-pdv button:not([disabled]):not([data-checkout-fechar]), .checkout-pdv input:not([disabled]), .checkout-pdv select:not([disabled]), .checkout-pdv textarea:not([disabled])")).filter((el) => el.offsetParent !== null);
          const atual = focaveis.indexOf(document.activeElement as HTMLElement);
          const proximo = atual < 0 ? (e.shiftKey ? focaveis.length - 1 : 0) : (atual + (e.shiftKey ? -1 : 1) + focaveis.length) % focaveis.length;
          focaveis[proximo]?.focus();
          return;
        }
        if (alvoCheckout && ["INPUT", "SELECT", "TEXTAREA"].includes(alvoCheckout.tagName)) {
          if (e.key === "Enter" && alvoCheckout.id === "checkout-recebido") finalizarCheckoutPdv();
          else if (e.key === "Enter" && alvoCheckout.id === "checkout-valor-forma") {
            if (checkoutPdv.forma === "dinheiro") document.getElementById("checkout-recebido")?.focus();
            else finalizarCheckoutPdv();
          }
          return;
        }
        if (e.key === "1") { setCheckoutPdv({ ...checkoutPdv, forma: "dinheiro" }); focarAposForma("dinheiro"); return; }
        if (e.key === "2") { setModalCartaoAberto(true); return; }
        if (e.key === "3") { setCheckoutPdv({ ...checkoutPdv, forma: "pix" }); focarAposForma("pix"); return; }
        if (e.key === "Enter") finalizarCheckoutPdv();
        return;
      }
      const alvo = e.target as HTMLElement;
      if (alvo && ["INPUT", "SELECT", "TEXTAREA"].includes(alvo.tagName)) return;
      if (papel !== "cozinha" && aba !== "operacao") return;
      if (papel === "cozinha" && (e.key === " " || e.code === "Space")) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.(); if (!e.repeat) silenciarSomCozinha(); return; }
      if (/^\d$/.test(e.key)) { setNumeroDigitado((n) => (n + e.key).slice(0, 6)); return; }
      if (e.key === "Backspace") { setNumeroDigitado((n) => n.slice(0, -1)); return; }
      if (e.key === "Escape") { setNumeroDigitado(""); setMesaSelecionada(null); setNovoPedidoPdvAberto(false); setRascunho([]); setItemMontando(null); return; }
      if (e.key === "Enter" && !numeroDigitado && mesaSelecionada !== null) {
        const atual = estadoRef.current;
        const mesa = atual?.mesas.find((m: any) => m.numero === mesaSelecionada);
        if (!mesa) return;
        if (mesa.estado === "aberta" || mesa.estado === "checkout") abrirCheckoutPdv(mesa.numero);
        else if (mesa.estado === "limpeza") agir({ acao: "liberar_mesa", numero: mesa.numero }, liberadaMensagem(mesa));
        return;
      }
      if (e.key !== "Enter" || !numeroDigitado) return;
      const numero = Number(numeroDigitado);
      const atualAntes = estadoRef.current;
      if (atualAntes && atualAntes.usuario.papel !== "cozinha") {
        const mesaDigitada = atualAntes.mesas.find((m: any) => m.numero === numero);
        if (!mesaDigitada || (mesaDigitada.tipo === "mesa" && mesaDigitada.area_ativa === 0)) {
          setErro(mesaDigitada ? `${nomeComanda(numero, mesaDigitada.tipo)} é de área desligada` : `${nomeComanda(numero)} não existe`);
          return;
        }
      }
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
        if (!mesa) { setErro(`${nomeComanda(numero)} não existe`); return; }
        setMesaSelecionada(numero);
        setAba("operacao");
        if (mesa.estado === "livre") agir({ acao: "abrir_mesa", numero }, `${nomeComanda(numero, mesa.tipo)} aberta`);
        else setAviso(`${nomeComanda(numero, mesa.tipo)}: ${estadoNome(mesa.estado, mesa.tipo)}`);
      }
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [Boolean(estado), papel, numeroDigitado, mesaSelecionada, checkoutPdv, modalCartaoAberto, novoPedidoPdvAberto, aba, recibo]);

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

  if (abertura !== "pronto") return (
    <main className="login-pagina">
      <section className="login-cartao">
        <img src="/api/icone?tamanho=512" alt="" width={72} height={72} className="login-icone" />
        <p className="login-marca-pequena">CODARIADEV</p>
        <h1 className="login-nome">Codaria<span>Food</span></h1>
        <h2>{abertura === "atualizando" ? "Atualizando o sistema…" : "Procurando atualização…"}</h2>
        <p className="login-ajuda">{aberturaErro || aberturaDetalhe}</p>
        {aberturaErro && <button onClick={() => setAbertura("pronto")} style={{ width: "100%", marginTop: 16, fontSize: 20, padding: 16 }}>Abrir o sistema</button>}
      </section>
    </main>
  );

  if (!estado && !sessaoConferida) return (
    <main className="login-pagina">
      <section className="login-cartao">
        <img src="/api/icone?tamanho=512" alt="" width={72} height={72} className="login-icone" />
        <p className="login-marca-pequena">CODARIADEV</p>
        <h1 className="login-nome">Codaria<span>Food</span></h1>
        <h2>Conferindo sua sessão…</h2>
        <p className="login-ajuda">{semConexao ? "O servidor do caixa está reiniciando ou atualizando. Sua sessão e as mesas ficam guardadas; esta tela entra sozinha quando ele responder, sem pedir login de novo." : "Um instante: voltando para onde você estava, sem pedir login de novo."}</p>
      </section>
    </main>
  );

  if (!estado) return (
    <main className="login-pagina">
      <section className="login-cartao">
        <img src="/api/icone?tamanho=512" alt="" width={72} height={72} className="login-icone" />
        <p className="login-marca-pequena">CODARIADEV</p>
        <h1 className="login-nome">Codaria<span>Food</span></h1>
        <h2>Login{rota !== "geral" ? ` · /${rota}` : ""}</h2>
        <p className="login-ajuda">{modoDemo ? "Modo demo: PIN rápido liberado para demonstração. Dono também entra com o e-mail e a senha criados pela Codaria." : "Dono entra com o e-mail e a senha criados pela Codaria. Equipe entra com o usuário e a senha criados pelo dono."}</p>
        <p className="login-pins">Tela cheia: aperte <strong>Esc</strong> para sair.</p>
        {trocaSenhaDono ? <>
          <p className="login-ajuda"><strong>Primeiro acesso{trocaSenhaDono.nome ? `, ${trocaSenhaDono.nome}` : ""}:</strong> troque a senha inicial que a Codaria passou por uma senha sua. Depois disso, a senha inicial some do painel da Codaria e você entra com e-mail e a nova senha, inclusive sem internet neste caixa.</p>
          <label className="rotulo">E-mail</label>
          <input readOnly autoComplete="off" name="codariafood-email-dono" value={trocaSenhaDono.email} style={{ fontSize: 20 }} />
          <label className="rotulo">Nova senha</label>
          <input autoFocus type="password" autoComplete="off" name="codariafood-nova-senha-dono" data-lpignore="true" data-1p-ignore="true" value={novaSenhaDono} onChange={(e) => setNovaSenhaDono(e.target.value)} style={{ fontSize: 20 }} />
          <label className="rotulo">Repita a nova senha</label>
          <input type="password" autoComplete="off" name="codariafood-confirma-senha-dono" data-lpignore="true" data-1p-ignore="true" value={confirmaSenhaDono} onChange={(e) => setConfirmaSenhaDono(e.target.value)} onKeyDown={(e) => e.key === "Enter" && trocarSenhaInicialDono()} style={{ fontSize: 20 }} />
          {erro && <p className="login-erro">{erro}</p>}
          <button onClick={trocarSenhaInicialDono} style={{ width: "100%", marginTop: 16, fontSize: 20, padding: 16 }}>Trocar senha e entrar</button>
          <button className="secundario" onClick={() => { setTrocaSenhaDono(null); setLoginSenha(""); setErro(""); }} style={{ width: "100%", marginTop: 8 }}>Voltar</button>
        </> : <>
        {modoDemo && <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button className={loginModo === "senha" ? "" : "secundario"} style={{ flex: 1 }} onClick={() => setLoginModo("senha")}>Usuário e senha</button>
          <button className={loginModo === "pin" ? "" : "secundario"} style={{ flex: 1 }} onClick={() => setLoginModo("pin")}>PIN rápido</button>
        </div>}
        {loginModo === "senha" || !modoDemo ? <>
          <label className="rotulo">E-mail ou usuário</label>
          <input autoFocus autoComplete="off" name="codariafood-acesso" data-lpignore="true" data-1p-ignore="true" value={loginUsuario} onChange={(e) => setLoginUsuario(mascaraIdentificador(e.target.value))} onKeyDown={(e) => e.key === "Enter" && entrar()} style={{ fontSize: 20 }} />
          <label className="rotulo">Senha</label>
          <input type="password" autoComplete="off" name="codariafood-acesso-senha" data-lpignore="true" data-1p-ignore="true" value={loginSenha} onChange={(e) => setLoginSenha(e.target.value)} onKeyDown={(e) => e.key === "Enter" && entrar()} style={{ fontSize: 20 }} />
        </> : <>
          <label className="rotulo">Seu PIN</label>
          <input autoFocus inputMode="numeric" type="password" autoComplete="one-time-code" name="codariafood-pin" data-lpignore="true" data-1p-ignore="true" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => e.key === "Enter" && entrar()} style={{ fontSize: 30, textAlign: "center", letterSpacing: 8 }} />
        </>}
        {erro && <p className="login-erro">{erro}</p>}
        <button onClick={entrar} style={{ width: "100%", marginTop: 16, fontSize: 20, padding: 16 }}>Entrar</button>
        {mostrarPinsPadrao && <p className="login-pins">Primeiro acesso pelo PIN rápido: dono 1000, recepção 2000, cozinha 3000, garçom 1: 4001, garçom 2: 4002. O dono entra com o e-mail e a senha inicial criados pela Codaria no CRM: no primeiro acesso (com internet) o sistema pede a troca da senha e vincula este caixa sozinho, sem configurar nada.</p>}
        </>}
      </section>
    </main>
  );

  const dono = papel === "dono";
  const cozinha = papel === "cozinha";
  const garcom = papel === "garcom";
  const mesasAbertas = estado.mesas.filter((m: any) => m.estado !== "livre");
  const mesasVisiveis = garcom ? mesasAbertas : estado.mesas;
  const mesaAtual = estado.mesas.find((m: any) => m.numero === mesaSelecionada) || null;
  const pedidosDaMesa = mesaAtual ? estado.pedidos.filter((p: any) => p.mesa_numero === mesaAtual.numero && (!mesaAtual.aberta_em || p.feito_em >= mesaAtual.aberta_em)) : [];
  const couvertMesa = (mesaAtual?.couvert_pessoas || 0) * (mesaAtual?.couvert_valor_centavos || 0);
  const totalMesa = mesaAtual?.checkout_total_centavos ?? pedidosDaMesa.reduce((s: number, p: any) => s + p.total_centavos, 0) + (mesaAtual?.taxa_entrega_centavos || 0) + couvertMesa;
  const garcomPodeCheckout = estado.config.pagamento_modo === "mesa";
  const garcomFechaMesa = estado.config.fechamento_garcom === "sim";
  const controlaEstoque = estado.config.controla_estoque === "sim";
  const nomeMesa = nomeDeComanda;
  const rotuloTipo = (mesa: any) => mesa?.tipo === "entrega" ? { total: "Total da entrega", itens: "Itens da entrega", nesta: "nesta entrega", conferir: "Só para conferir na entrega", entregue: "Marcar entregue" } : mesa?.tipo === "balcao" ? { total: "Total do balcão", itens: "Itens do balcão", nesta: "neste balcão", conferir: "Só para conferir no balcão", entregue: "Entreguei no balcão" } : { total: "Total da mesa", itens: "Itens da mesa", nesta: "nesta mesa", conferir: "Só para conferir na mesa", entregue: "Entreguei na mesa" };
  const rotuloEstoque = (i: any) => {
    if (!controlaEstoque || i.estoque_quantidade === null || i.estoque_quantidade === undefined) return null;
    if (i.estoque_quantidade <= 0) return { texto: "sem estoque", cor: "#fca5a5" };
    if (i.estoque_quantidade <= (i.estoque_minimo || 0)) return { texto: `acabando: ${i.estoque_quantidade}`, cor: "#fde68a" };
    return { texto: `estoque: ${i.estoque_quantidade}`, cor: "#9ca3af" };
  };
  function imprimir(dados: any) {
    setImpressao(dados);
    setTimeout(() => window.print(), 80);
  }
  function imprimirPedido(pedido: any) {
    const mesa = estado.mesas.find((m: any) => m.numero === pedido.mesa_numero);
    imprimir({ titulo: "Pedido para a cozinha", estabelecimento: estado.config.nome_estabelecimento || "CodariaFood", mesa: mesa ? nomeMesa(mesa) : nomeComanda(pedido.mesa_numero), pedido_id: pedido.id, quando: pedido.feito_em, quem: pedido.garcom_nome, itens: pedido.itens.map((i: any) => ({ nome: i.nome, quantidade: i.quantidade, preco_centavos: i.preco_centavos, detalhe: [...lista(i.retiradas).map((r: string) => `SEM ${r.toUpperCase()}`), ...lista(i.opcionais).map((o: string) => `+ ${o}`), i.observacao].filter(Boolean).join(" · ") })), total_centavos: pedido.total_centavos });
  }
  function imprimirComandaMesa() {
    if (!mesaAtual) return;
    imprimir({ titulo: "Comanda", estabelecimento: estado.config.nome_estabelecimento || "CodariaFood", mesa: nomeMesa(mesaAtual), quando: new Date().toISOString(), quem: estado.usuario.nome, itens: pedidosDaMesa.flatMap((pedido: any) => pedido.itens.map((i: any) => ({ nome: i.nome, quantidade: i.quantidade, preco_centavos: i.preco_centavos }))), total_centavos: totalMesa });
  }
  const fila = estado.pedidos.filter((p: any) => p.estado !== "entregue");
  const pedidoAtual = estado.pedidos.find((p: any) => p.id === pedidoSelecionado) || fila[0] || null;
  const totalRascunho = rascunho.reduce((s, l) => s + l.preco_centavos * l.quantidade, 0);
  const linhasCheckout = checkoutPdv ? [
    ...pedidosDaMesa.flatMap((pedido: any) => pedido.itens.map((linha: any) => ({ nome: linha.nome, preco_centavos: linha.preco_centavos, quantidade: linha.quantidade, adicionado: false, indiceAdicionado: -1 }))),
    ...checkoutPdv.itensAdicionados.map((linha: any, indice: number) => ({ ...linha, adicionado: true, indiceAdicionado: indice })),
  ] : [];
  const subtotalCheckout = linhasCheckout.reduce((soma: number, linha: any) => soma + linha.preco_centavos * linha.quantidade, 0);
  const descontoCheckout = checkoutPdv ? paraCentavos(checkoutPdv.desconto) ?? 0 : 0;
  const acrescimoCheckout = checkoutPdv ? paraCentavos(checkoutPdv.acrescimo) ?? 0 : 0;
  const taxaEntregaCheckout = mesaAtual?.taxa_entrega_centavos || 0;
  const couvertCheckout = (mesaAtual?.couvert_pessoas || 0) * (mesaAtual?.couvert_valor_centavos || 0);
  const totalCheckout = subtotalCheckout - descontoCheckout + acrescimoCheckout + taxaEntregaCheckout + couvertCheckout;
  const parciaisCheckout: any[] = checkoutPdv?.parciais || [];
  const pagoParcialCheckout = parciaisCheckout.reduce((soma: number, parte: any) => soma + parte.valor_centavos, 0);
  const restanteCheckout = totalCheckout - pagoParcialCheckout;
  const conferenciaCompleta = Boolean(checkoutPdv?.conferenciaGarcom) && parciaisCheckout.length > 0 && restanteCheckout <= 0;
  const recebidoCheckout = checkoutPdv && checkoutPdv.recebido ? paraCentavos(checkoutPdv.recebido) : null;
  const valorFormaCheckout = checkoutPdv && checkoutPdv.valorForma ? paraCentavos(checkoutPdv.valorForma) : null;
  const trocoCheckout = recebidoCheckout === null || !checkoutPdv || checkoutPdv.forma !== "dinheiro" ? null : recebidoCheckout - (valorFormaCheckout ?? Math.max(0, restanteCheckout));
  const pessoasCheckout = Math.max(1, Math.min(99, Number(checkoutPdv?.pessoas) || 1));
  const porPessoaCheckout = totalCheckout > 0 ? Math.ceil(totalCheckout / pessoasCheckout) : 0;
  const ultimaPessoaCheckout = totalCheckout > 0 ? totalCheckout - porPessoaCheckout * (pessoasCheckout - 1) : 0;

  function abrirCheckoutPdv(numero: number) {
    setErro("");
    const mesa = estadoRef.current?.mesas.find((m: any) => m.numero === numero);
    const formasGarcom = mesa?.estado === "checkout" && Array.isArray(mesa.checkout_formas) ? mesa.checkout_formas : [];
    const dinheiroGarcom = formasGarcom.find((f: any) => f.forma === "dinheiro");
    const primeiraGarcom = formasGarcom[0];
    const emReais = (centavos: number) => String(centavos / 100).replace(".", ",");
    setCheckoutPdv({ numero, itensAdicionados: [], desconto: "", acrescimo: "", forma: primeiraGarcom?.forma || "dinheiro", recebido: dinheiroGarcom ? emReais(dinheiroGarcom.recebido_centavos ?? dinheiroGarcom.valor_centavos) : "", valorForma: primeiraGarcom ? emReais(primeiraGarcom.valor_centavos) : "", parciais: formasGarcom, pessoas: "1", avulsoNome: "", avulsoPreco: "", conferenciaGarcom: formasGarcom.length > 0, recebidoGarcom: dinheiroGarcom ? emReais(dinheiroGarcom.recebido_centavos ?? dinheiroGarcom.valor_centavos) : "" });
  }
  function fecharCheckoutPdv() {
    setCheckoutPdv(null);
    setModalCartaoAberto(false);
  }
  async function finalizarCheckoutPdv() {
    if (!checkoutPdv) return;
    const desconto = paraCentavos(checkoutPdv.desconto);
    const acrescimo = paraCentavos(checkoutPdv.acrescimo);
    if (desconto === null || acrescimo === null) { setErro("Desconto e acréscimo devem ser valores válidos"); return; }
    const atual = estadoRef.current;
    const mesa = atual?.mesas.find((m: any) => m.numero === checkoutPdv.numero);
    const base = atual && mesa ? atual.pedidos.filter((pedido: any) => pedido.mesa_numero === mesa.numero && (!mesa.aberta_em || pedido.feito_em >= mesa.aberta_em)).reduce((soma: number, pedido: any) => soma + pedido.total_centavos, 0) : 0;
    const subtotal = base + checkoutPdv.itensAdicionados.reduce((soma: number, linha: any) => soma + linha.preco_centavos * linha.quantidade, 0);
    const taxaEntrega = mesa?.taxa_entrega_centavos || 0;
    const couvert = (mesa?.couvert_pessoas || 0) * (mesa?.couvert_valor_centavos || 0);
    const total = subtotal - desconto + acrescimo + taxaEntrega + couvert;
    if (total < 0) { setErro("Desconto maior que o subtotal mais acréscimo"); return; }
    const parciais = [...(checkoutPdv.parciais || [])];
    const pagoParcial = parciais.reduce((soma: number, parte: any) => soma + parte.valor_centavos, 0);
    const restante = total - pagoParcial;
    if (restante < 0) { setErro("Os pagamentos parciais passam do total; remova uma parte"); return; }
    if (restante > 0) {
      const valorForma = checkoutPdv.valorForma ? paraCentavos(checkoutPdv.valorForma) : restante;
      if (valorForma === null || valorForma <= 0) { setErro("Informe o valor desta forma de pagamento"); return; }
      if (valorForma < restante) { setErro(`Ainda faltam ${reais(restante - valorForma)}: adicione esta parte e complete com outra forma`); return; }
      if (valorForma > restante) { setErro("Esta parte passa do restante do checkout"); return; }
      let recebidoParte: number | null = null;
      if (checkoutPdv.forma === "dinheiro") {
        recebidoParte = checkoutPdv.recebido ? paraCentavos(checkoutPdv.recebido) : null;
        if (recebidoParte === null) { setErro("Informe o valor recebido em dinheiro"); return; }
        if (recebidoParte < valorForma) { setErro("Valor recebido menor que a parte em dinheiro"); return; }
      }
      parciais.push({ forma: checkoutPdv.forma, valor_centavos: valorForma, recebido_centavos: recebidoParte });
    }
    if (checkoutPdv.conferenciaGarcom) {
      const indiceDinheiro = parciais.findIndex((parte: any) => parte.forma === "dinheiro");
      if (indiceDinheiro >= 0) {
        const recebidoGarcom = paraCentavos(checkoutPdv.recebidoGarcom);
        if (recebidoGarcom === null) { setErro("Informe o valor em dinheiro que o garçom entregou no caixa"); return; }
        parciais[indiceDinheiro] = { ...parciais[indiceDinheiro], recebido_centavos: recebidoGarcom };
      }
    }
    const itensRecibo = [...pedidosDaMesa.flatMap((pedido: any) => pedido.itens.map((i: any) => ({ nome: i.nome, quantidade: i.quantidade, preco_centavos: i.preco_centavos }))), ...checkoutPdv.itensAdicionados.map((i: any) => ({ nome: i.nome, quantidade: i.quantidade, preco_centavos: i.preco_centavos }))];
    const mesaRecibo = mesaAtual ? nomeMesa(mesaAtual) : nomeComanda(checkoutPdv.numero);
    const pendentesCheckout = atual ? atual.pedidos.filter((pedido: any) => pedido.mesa_numero === checkoutPdv.numero && pedido.estado !== "entregue" && (!mesa?.aberta_em || pedido.feito_em >= mesa.aberta_em)).length : 0;
    if (pendentesCheckout > 0 && mesa?.tipo !== "mesa" && !checkoutPdv.confirmouPendente) { setErro("Confirme que sabe que o pedido ainda não foi entregue para finalizar mesmo assim"); return; }
    const dados = await agir({ acao: "finalizar_checkout_pdv", numero: checkoutPdv.numero, itens_adicionados: checkoutPdv.itensAdicionados, desconto_centavos: desconto, acrescimo_centavos: acrescimo, formas: parciais, confirmou_pendente: Boolean(checkoutPdv.confirmouPendente) }, `Checkout de ${mesa ? nomeMesa(mesa) : nomeComanda(checkoutPdv.numero)} finalizado; ${aguardandoNome(mesa?.tipo).toLowerCase()}`);
    if (dados) {
      fecharCheckoutPdv();
      setRecibo({ titulo: "Recibo", estabelecimento: estado.config.nome_estabelecimento || "CodariaFood", mesa: mesaRecibo, quando: new Date().toISOString(), quem: estado.usuario.nome, itens: itensRecibo, subtotal_centavos: subtotal, desconto_centavos: desconto, acrescimo_centavos: acrescimo, taxa_entrega_centavos: taxaEntrega, couvert_centavos: couvert, couvert_pessoas: mesa?.couvert_pessoas || 0, total_centavos: total, formas: dados.pagamento?.formas || parciais, troco_centavos: dados.pagamento?.troco_centavos ?? null });
    }
  }

  function marcos(pedido: any, compacto = false) {
    const linhas: [string, string | null, string][] = [
      ["Pedido feito", pedido.feito_em, pedido.garcom_nome],
      ["Início do preparo", pedido.preparo_em, pedido.preparo_por_nome],
      ["Finalização", pedido.finalizado_em, pedido.finalizado_por_nome],
      ["Entrega", pedido.entregue_em, pedido.entregue_por_nome],
    ];
    return <div style={{ display: "grid", gridTemplateColumns: compacto ? "repeat(2,minmax(0,1fr))" : "repeat(auto-fit,minmax(150px,1fr))", gap: compacto ? 6 : 8, marginTop: compacto ? 8 : 12 }}>
      {linhas.map(([nome, quando, quem]) => <div key={nome} style={{ background: "#1e293b", borderRadius: compacto ? 8 : 12, padding: compacto ? "6px 8px" : "10px 12px", opacity: quando ? 1 : .45 }}>
        <div style={{ fontSize: compacto ? 11 : 12, color: "#9ca3af", fontWeight: 700 }}>{nome}</div>
        <div style={{ fontWeight: 800, fontSize: compacto ? 13 : undefined }}>{hora(quando)}{quem ? ` · ${quem}` : ""}</div>
      </div>)}
    </div>;
  }
  function itensDoPedido(pedido: any, grande = false, compacto = false) {
    return <div style={{ display: "grid", gap: grande ? 18 : compacto ? 6 : 10, marginTop: compacto ? 8 : 12 }}>
      {pedido.itens.map((i: any) => <div key={i.id} style={{ background: "#1e293b", borderRadius: compacto ? 10 : 14, padding: grande ? 20 : compacto ? 8 : 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <strong style={{ fontSize: grande ? 34 : compacto ? 15 : 18 }}>{i.quantidade}× {i.nome}</strong>
          {!grande && <span style={{ color: "#a78bfa", fontWeight: 800 }}>{reais(i.preco_centavos * i.quantidade)}</span>}
        </div>
        {lista(i.retiradas).map((r: string) => <div key={r} style={{ marginTop: grande ? 12 : 6, background: "#450a0a", color: "#fca5a5", border: "1px solid rgba(239,68,68,.5)", borderRadius: 10, padding: grande ? "12px 16px" : compacto ? "4px 8px" : "6px 10px", fontSize: grande ? 30 : compacto ? 13 : 15, fontWeight: 800 }}>SEM {r.toUpperCase()}</div>)}
        {lista(i.opcionais).map((o: string) => <div key={o} style={{ marginTop: grande ? 12 : 6, background: "#052e22", color: "#6ee7b7", border: "1px solid rgba(52,211,153,.45)", borderRadius: 10, padding: grande ? "12px 16px" : compacto ? "4px 8px" : "6px 10px", fontSize: grande ? 30 : compacto ? 13 : 15, fontWeight: 800 }}>+ {o.toUpperCase()}</div>)}
        {i.observacao && <p style={{ color: "#fcd34d", fontWeight: 700, fontSize: grande ? 24 : compacto ? 13 : 15, margin: compacto ? "6px 0 0" : "10px 0 0" }}>{i.observacao}</p>}
      </div>)}
    </div>;
  }
  function cartaoPedido(pedido: any, mostrarMesa = true, compacto = false) {
    const selo = estadosPedido[pedido.estado];
    const espera = minutos(pedido.feito_em, pedido.finalizado_em);
    return <article key={pedido.id} className="cartao" style={{ padding: compacto ? 10 : 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <strong style={{ fontSize: compacto ? 16 : 20 }}>Pedido {pedido.id}{mostrarMesa ? ` · ${nomeComanda(pedido.mesa_numero)}` : ""}{pedido.origem === "self_service" ? " · 📱 Self-service" : ""}</strong>
        <span className="selo" style={{ color: selo.cor, background: selo.fundo }}>{selo.nome}</span>
      </div>
      <p style={{ color: "#9ca3af", margin: compacto ? "4px 0 0" : "8px 0 0", fontSize: compacto ? 13 : undefined }}>Lançado por {pedido.garcom_nome} às {hora(pedido.feito_em)} · {espera} min{pedido.estado === "finalizado" ? ` · pronto há ${minutos(pedido.finalizado_em)} min` : ""} · <strong style={{ color: "#f3f4f6" }}>{reais(pedido.total_centavos)}</strong></p>
      {itensDoPedido(pedido, false, compacto)}
      <button className="secundario" style={{ width: "100%", marginTop: compacto ? 8 : 14, fontSize: compacto ? 13 : 15, padding: compacto ? "8px 12px" : "11px 16px" }} onClick={() => imprimirPedido(pedido)}>Imprimir pedido</button>
      {pedido.estado === "finalizado" && !cozinha && <button className="sucesso" style={{ width: "100%", marginTop: compacto ? 8 : 14, fontSize: compacto ? 14 : 17, padding: compacto ? "9px 14px" : "14px 22px" }} onClick={() => acaoGarcom({ acao: "entregar_pedido", pedido_id: pedido.id }, `Pedido ${pedido.id} entregue`, "Quem entregou este pedido?")}>{pedido.mesa_numero >= 951 && pedido.mesa_numero <= 960 ? "Marcar entregue" : pedido.mesa_numero >= 901 && pedido.mesa_numero <= 910 ? "Entreguei no balcão" : "Entreguei na mesa"}</button>}
    </article>;
  }

  function montadorPedido(compacto = false, aoConfirmar?: () => void, semTitulo = false) {
    if (!mesaAtual || mesaAtual.estado !== "aberta") return null;
    return <section className="cartao" style={{ marginTop: compacto ? 0 : 16, padding: compacto ? 12 : undefined }}>
      {!semTitulo && <h3 style={{ margin: compacto ? "0 0 4px" : undefined, marginTop: 0, fontSize: compacto ? 17 : 22 }}>Novo pedido · {nomeMesa(mesaAtual)}</h3>}
      {estado.categorias.map((cat: any) => <div key={cat.id} style={{ marginTop: compacto ? 8 : 14 }}>
        <h4 style={{ color: "#9ca3af", margin: compacto ? "0 0 6px" : "0 0 8px", fontSize: compacto ? 13 : undefined }}>{cat.nome}</h4>
        <div style={{ display: "grid", gridTemplateColumns: compacto ? "repeat(auto-fill,minmax(104px,1fr))" : "repeat(auto-fill,minmax(128px,1fr))", gap: compacto ? 6 : 8 }}>
          {estado.itens.filter((i: any) => i.categoria_id === cat.id).map((i: any) => { const estoque = rotuloEstoque(i); const semEstoque = controlaEstoque && estado.config.bloqueio_estoque === "sim" && i.estoque_quantidade !== null && i.estoque_quantidade !== undefined && i.estoque_quantidade <= 0; return <button key={i.id} disabled={semEstoque} className="secundario" style={{ minHeight: compacto ? 44 : 58, textAlign: "left", fontSize: compacto ? 13 : 15, padding: compacto ? "6px 8px" : "8px 10px" }} onClick={() => setItemMontando({ ...i, quantidade: 1, opcionaisEscolhidos: [], retiradasEscolhidas: [], observacao: "" })}>
            {i.nome}<br /><small style={{ color: "#a78bfa", fontWeight: 800, fontSize: compacto ? 12 : undefined }}>{reais(i.preco_centavos)}</small>{estoque && <><br /><small style={{ color: estoque.cor, fontWeight: 800, fontSize: compacto ? 11 : 12 }}>{estoque.texto}</small></>}
          </button>; })}
        </div>
      </div>)}
      {itemMontando && <div style={{ marginTop: compacto ? 10 : 18, background: "#1e293b", borderRadius: compacto ? 12 : 16, padding: compacto ? 10 : 18 }}>
        <strong style={{ fontSize: compacto ? 17 : 24 }}>{itemMontando.nome}</strong>
        <div style={{ display: "flex", gap: compacto ? 6 : 10, alignItems: "center", marginTop: compacto ? 8 : 14 }}>
          <button className="secundario" style={{ fontSize: compacto ? 16 : 22, padding: compacto ? "6px 12px" : "10px 20px" }} onClick={() => setItemMontando({ ...itemMontando, quantidade: Math.max(1, itemMontando.quantidade - 1) })}>−</button>
          <strong style={{ fontSize: compacto ? 20 : 26, minWidth: compacto ? 32 : 44, textAlign: "center" }}>{itemMontando.quantidade}</strong>
          <button className="secundario" style={{ fontSize: compacto ? 16 : 22, padding: compacto ? "6px 12px" : "10px 20px" }} onClick={() => setItemMontando({ ...itemMontando, quantidade: Math.min(99, itemMontando.quantidade + 1) })}>+</button>
        </div>
        {lista(itemMontando.retiradas).length > 0 && <><p style={{ color: "#fca5a5", fontWeight: 800, margin: compacto ? "8px 0 6px" : undefined, fontSize: compacto ? 13 : undefined }}>Tirar:</p>
          <div style={{ display: "flex", gap: compacto ? 6 : 10, flexWrap: "wrap" }}>{lista(itemMontando.retiradas).map((r: string) => {
            const ativo = itemMontando.retiradasEscolhidas.includes(r);
            return <button key={r} className={ativo ? "perigo" : "secundario"} style={{ fontSize: compacto ? 13 : 18, padding: compacto ? "8px 10px" : "14px 20px" }} onClick={() => setItemMontando({ ...itemMontando, retiradasEscolhidas: ativo ? itemMontando.retiradasEscolhidas.filter((x: string) => x !== r) : [...itemMontando.retiradasEscolhidas, r] })}>SEM {r.toUpperCase()}</button>;
          })}</div></>}
        {lista(itemMontando.opcionais).length > 0 && <><p style={{ color: "#6ee7b7", fontWeight: 800, margin: compacto ? "8px 0 6px" : undefined, fontSize: compacto ? 13 : undefined }}>Adicionar:</p>
          <div style={{ display: "flex", gap: compacto ? 6 : 10, flexWrap: "wrap" }}>{lista(itemMontando.opcionais).map((o: string) => {
            const ativo = itemMontando.opcionaisEscolhidos.includes(o);
            return <button key={o} className={ativo ? "sucesso" : "secundario"} style={{ fontSize: compacto ? 13 : 18, padding: compacto ? "8px 10px" : "14px 20px" }} onClick={() => setItemMontando({ ...itemMontando, opcionaisEscolhidos: ativo ? itemMontando.opcionaisEscolhidos.filter((x: string) => x !== o) : [...itemMontando.opcionaisEscolhidos, o] })}>+ {o}</button>;
          })}</div></>}
        <label className="rotulo" style={compacto ? { margin: "8px 0 4px", fontSize: 12 } : undefined}>Observação</label>
        <input style={compacto ? { padding: "8px 10px", fontSize: 14 } : undefined} value={itemMontando.observacao} onChange={(e) => setItemMontando({ ...itemMontando, observacao: e.target.value })} placeholder="Ex.: ponto da carne, sem sal" />
        <div style={{ display: "flex", gap: compacto ? 6 : 10, marginTop: compacto ? 10 : 16, flexWrap: "wrap" }}>
          <button style={{ fontSize: compacto ? 14 : 18, padding: compacto ? "10px 16px" : "14px 24px" }} onClick={() => { setRascunho([...rascunho, { item_id: itemMontando.id, nome: itemMontando.nome, preco_centavos: itemMontando.preco_centavos, quantidade: itemMontando.quantidade, opcionais: itemMontando.opcionaisEscolhidos, retiradas: itemMontando.retiradasEscolhidas, observacao: itemMontando.observacao }]); setItemMontando(null); }}>Adicionar ao pedido</button>
          <button className="secundario" style={compacto ? { fontSize: 14, padding: "10px 16px" } : undefined} onClick={() => setItemMontando(null)}>Cancelar</button>
        </div>
      </div>}
      {rascunho.length > 0 && <div style={{ marginTop: compacto ? 10 : 18 }}>
        <h4 style={{ margin: compacto ? "0 0 6px" : "0 0 10px", fontSize: compacto ? 15 : undefined }}>Pedido ainda não confirmado</h4>
        <div style={{ display: "grid", gap: compacto ? 6 : 8 }}>
          {rascunho.map((l, indice) => <div key={indice} style={{ display: "flex", justifyContent: "space-between", gap: compacto ? 6 : 10, alignItems: "center", background: "#1e293b", borderRadius: compacto ? 10 : 12, padding: compacto ? "6px 10px" : "10px 14px", flexWrap: "wrap", fontSize: compacto ? 13 : undefined }}>
            <span><strong>{l.quantidade}× {l.nome}</strong>{l.retiradas.map((r: string) => <span key={r} style={{ color: "#fca5a5", fontWeight: 800 }}> · SEM {r.toUpperCase()}</span>)}{l.opcionais.map((o: string) => <span key={o} style={{ color: "#6ee7b7", fontWeight: 700 }}> · + {o}</span>)}{l.observacao ? <span style={{ color: "#fcd34d" }}> · {l.observacao}</span> : null}</span>
            <span style={{ display: "flex", gap: 10, alignItems: "center" }}><strong>{reais(l.preco_centavos * l.quantidade)}</strong>
              <button className="perigo" style={compacto ? { fontSize: 13, padding: "6px 10px" } : undefined} onClick={() => setRascunho(rascunho.filter((_, i) => i !== indice))}>Excluir</button></span>
          </div>)}
        </div>
        <button className="sucesso" style={{ marginTop: compacto ? 10 : 16, fontSize: compacto ? 16 : 20, padding: compacto ? "12px 20px" : "16px 28px", width: "100%" }} onClick={async () => {
          const dados = await confirmarPedido(mesaAtual.numero, rascunho);
          if (dados) { setRascunho([]); aoConfirmar?.(); }
        }}>Confirmar pedido · {reais(totalRascunho)}</button>
      </div>}
    </section>;
  }

  function abrirNovoPedidoPdv() {
    setRascunho([]);
    setItemMontando(null);
    setNovoPedidoPdvAberto(true);
  }
  function fecharNovoPedidoPdv() {
    setNovoPedidoPdvAberto(false);
    setRascunho([]);
    setItemMontando(null);
  }
  function modalNovoPedidoPdv() {
    if (!novoPedidoPdvAberto || garcom || !mesaAtual || mesaAtual.estado !== "aberta") return null;
    return <div className="modal-fundo" style={{ zIndex: 80, placeItems: "center", padding: 12 }} role="dialog" aria-modal="true" aria-label={`Novo pedido · ${nomeMesa(mesaAtual)}`} onClick={fecharNovoPedidoPdv}>
      <section className="cartao modal-painel" style={{ width: "min(96vw, 920px)" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-painel-cabecalho">
          <h2 style={{ margin: 0, fontSize: 24 }}>Novo pedido · {nomeMesa(mesaAtual)}</h2>
          <button className="secundario" aria-label="Fechar" onClick={fecharNovoPedidoPdv} style={{ minWidth: 40, minHeight: 40, fontSize: 17, padding: 6 }}>✕</button>
        </div>
        <div className="modal-painel-corpo">
          {montadorPedido(true, () => setNovoPedidoPdvAberto(false), true)}
          <button className="secundario" style={{ marginTop: 12, width: "100%", fontSize: 15, padding: "11px 16px" }} onClick={fecharNovoPedidoPdv}>Cancelar e voltar para a comanda</button>
        </div>
      </section>
    </div>;
  }

  function fecharModalGarcom() {
    setCheckoutGarcom(null);
    setMesaSelecionada(null);
    setRascunho([]);
    setItemMontando(null);
  }
  function modalMesaGarcom() {
    if (!garcom || !mesaAtual || mesaAtual.estado === "livre") return null;
    const categoriaAtual = estado.categorias.find((c: any) => c.id === categoriaSelecionada) || estado.categorias[0];
    const itensCategoria = categoriaAtual ? estado.itens.filter((i: any) => i.categoria_id === categoriaAtual.id) : [];
    return <div className="modal-fundo" role="dialog" aria-modal="true" aria-label={nomeMesa(mesaAtual)} onClick={fecharModalGarcom}>
      <section className="modal-garcom" onClick={(e) => e.stopPropagation()}>
        <header className="modal-cabecalho">
          <div className="modal-cabecalho-titulo">
            <strong style={{ fontSize: 26 }}>{nomeMesa(mesaAtual)}</strong>
            {mesaAtual.tipo === "mesa" && <span style={{ color: "#9ca3af", marginLeft: 8 }}>{mesaAtual.area}</span>}
            <div style={{ color: "#a78bfa", fontWeight: 800 }}>{mesaAtual.estado === "aberta" ? rotuloTipo(mesaAtual).total : "Total do checkout"}: {reais(totalMesa)}</div>
            <span className="selo" style={{ color: estadosMesa[mesaAtual.estado].cor, background: estadosMesa[mesaAtual.estado].fundo, marginTop: 6 }}>{estadoNome(mesaAtual.estado, mesaAtual.tipo)}</span>
          </div>
          <div className="modal-cabecalho-acoes">
            <button className="secundario" onClick={() => mostrarComanda(mesaAtual.numero)}>QR comanda</button>
            <button className="secundario modal-fechar" aria-label="Fechar" onClick={fecharModalGarcom}>✕</button>
          </div>
        </header>
        {pedidosDaMesa.length > 0 && <div className="modal-pedidos">
          {pedidosDaMesa.map((p: any) => <div key={p.id} className="modal-pedido-linha">
            <span><strong>Pedido {p.id}</strong> · {estadosPedido[p.estado].nome} · {reais(p.total_centavos)}</span>
            {p.estado === "finalizado" && <button className="sucesso" onClick={() => acaoGarcom({ acao: "entregar_pedido", pedido_id: p.id }, `Pedido ${p.id} entregue`, "Quem entregou este pedido?")}>Entreguei</button>}
          </div>)}
        </div>}
        {mesaAtual.estado === "checkout" && <div className="modal-pedidos" style={{ color: "#ffedd5", background: "#431407", border: "2px solid #ea580c", borderRadius: 12, padding: "10px 12px", fontWeight: 800, fontSize: 19 }}>Checkout feito por {mesaAtual.checkout_por_nome} às {hora(mesaAtual.checkout_em)}. Leve a comanda ou o dinheiro ao caixa para confirmar.</div>}
        {mesaAtual.estado === "limpeza" && <div className="modal-pedidos" style={{ color: "#fef3c7", background: "#451a03", border: "2px solid #d97706", borderRadius: 12, padding: "10px 12px", fontWeight: 800, fontSize: 19 }}>Checkout confirmado{mesaAtual.checkout_confirmado_por_nome ? ` por ${mesaAtual.checkout_confirmado_por_nome}` : ""} às {hora(mesaAtual.checkout_confirmado_em)}. {nomeMesa(mesaAtual)} {aguardandoNome(mesaAtual.tipo).toLowerCase()}.</div>}
        {mesaAtual.estado === "aberta" && !itemMontando && checkoutGarcom?.numero !== mesaAtual.numero && <>
          <nav className="modal-categorias">
            {estado.categorias.map((cat: any) => <button key={cat.id} className={categoriaAtual?.id === cat.id ? "" : "secundario"} onClick={() => setCategoriaSelecionada(cat.id)}>{cat.nome}</button>)}
          </nav>
          <div className="modal-itens">
            {itensCategoria.map((i: any) => { const estoque = rotuloEstoque(i); const semEstoque = controlaEstoque && estado.config.bloqueio_estoque === "sim" && i.estoque_quantidade !== null && i.estoque_quantidade !== undefined && i.estoque_quantidade <= 0; return <button key={i.id} disabled={semEstoque} className="secundario modal-item" onClick={() => setItemMontando({ ...i, quantidade: 1, opcionaisEscolhidos: [], retiradasEscolhidas: [], observacao: "" })}>
              <span>{i.nome}</span>
              <small>{reais(i.preco_centavos)}</small>
              {estoque && <small style={{ color: estoque.cor }}>{estoque.texto}</small>}
            </button>; })}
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
        {mesaAtual.estado === "aberta" && checkoutGarcom?.numero === mesaAtual.numero && (() => {
          const parciais: any[] = checkoutGarcom.parciais || [];
          const pago = parciais.reduce((t: number, parte: any) => t + parte.valor_centavos, 0);
          const restante = totalMesa - pago;
          const valorForma = checkoutGarcom.valorForma ? paraCentavos(checkoutGarcom.valorForma) : Math.max(0, restante);
          const recebido = checkoutGarcom.recebido ? paraCentavos(checkoutGarcom.recebido) : null;
          const troco = checkoutGarcom.forma === "dinheiro" && recebido !== null && valorForma !== null ? recebido - valorForma : null;
          const adicionarParte = () => {
            if (!valorForma || valorForma <= 0 || valorForma > restante) { setErro("Informe um valor válido, sem passar do restante"); return; }
            if (checkoutGarcom.forma === "dinheiro" && (recebido === null || recebido < valorForma)) { setErro("Informe o valor recebido em dinheiro, sem faltar"); return; }
            setErro("");
            setCheckoutGarcom({ ...checkoutGarcom, valorForma: "", recebido: "", parciais: [...parciais, { forma: checkoutGarcom.forma, valor_centavos: valorForma, recebido_centavos: checkoutGarcom.forma === "dinheiro" ? recebido : null }] });
          };
          const confirmar = async () => {
            const formas = [...parciais];
            if (restante > 0) {
              if (!valorForma || valorForma !== restante) { setErro(`Ainda faltam ${reais(restante - (valorForma || 0))}: adicione esta parte e complete com outra forma`); return; }
              if (checkoutGarcom.forma === "dinheiro" && (recebido === null || recebido < valorForma)) { setErro("Informe o valor recebido em dinheiro, sem faltar"); return; }
              formas.push({ forma: checkoutGarcom.forma, valor_centavos: valorForma, recebido_centavos: checkoutGarcom.forma === "dinheiro" ? recebido : null });
            }
            const dados = await acaoGarcom({ acao: "checkout_mesa", numero: mesaAtual.numero, formas }, garcomFechaMesa ? `Checkout ${referenciaComanda(mesaAtual.numero, mesaAtual.tipo)} aguardando o caixa conferir` : `Pagamento recebido na mesa; o caixa confere e fecha ${estaComanda(mesaAtual.tipo)} depois`, garcomFechaMesa ? `Quem está fechando ${estaComanda(mesaAtual.tipo)}?` : `Quem recebeu o pagamento ${referenciaComanda(mesaAtual.numero, mesaAtual.tipo)}?`);
            if (dados) fecharModalGarcom();
          };
          return <div className="modal-pagamento-garcom">
            <strong style={{ fontSize: 19 }}>Pagamento · total {reais(totalMesa)}{restante !== totalMesa ? ` · restante ${reais(Math.max(0, restante))}` : ""}</strong>
            {parciais.map((parte: any, indice: number) => <div key={indice} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span><strong>{{ dinheiro: "Dinheiro", cartao_credito: "Crédito", cartao_debito: "Débito", pix: "Pix" }[parte.forma as string] || parte.forma}</strong> · {reais(parte.valor_centavos)}{parte.forma === "dinheiro" && parte.recebido_centavos > parte.valor_centavos ? ` · troco ${reais(parte.recebido_centavos - parte.valor_centavos)}` : ""}</span>
              <button className="perigo" aria-label="Remover parte" onClick={() => setCheckoutGarcom({ ...checkoutGarcom, parciais: parciais.filter((_: any, i: number) => i !== indice) })}>✕</button>
            </div>)}
            <div className="modal-pagamento-formas">
              {[["dinheiro", "Dinheiro"], ["cartao_credito", "Crédito"], ["cartao_debito", "Débito"], ["pix", "Pix"]].map(([valor, nome]) => <button key={valor} className={checkoutGarcom.forma === valor ? "" : "secundario"} style={{ flex: 1, minHeight: 48 }} onClick={() => setCheckoutGarcom({ ...checkoutGarcom, forma: valor })}>{nome}</button>)}
            </div>
            <div className="modal-pagamento-valores">
              <label>Valor nesta forma<input inputMode="decimal" placeholder={reais(Math.max(0, restante)).replace("R$", "").trim()} value={checkoutGarcom.valorForma} onChange={(e) => setCheckoutGarcom({ ...checkoutGarcom, valorForma: e.target.value })} /></label>
              {checkoutGarcom.forma === "dinheiro" && <label>Recebido em dinheiro<input inputMode="decimal" placeholder="0,00" value={checkoutGarcom.recebido} onChange={(e) => setCheckoutGarcom({ ...checkoutGarcom, recebido: e.target.value })} /></label>}
            </div>
            {checkoutGarcom.forma === "dinheiro" && <p style={{ margin: 0, fontWeight: 800, color: troco !== null && troco >= 0 ? "#6ee7b7" : "#fca5a5" }}>{troco === null ? "Informe o valor recebido" : troco >= 0 ? `Troco: ${reais(troco)}` : `Faltam ${reais(-troco)}`}</p>}
            <div className="modal-pagamento-acoes">
              <button className="secundario" style={{ flex: 1, minHeight: 48 }} onClick={adicionarParte}>Adicionar parte</button>
              <button className="sucesso" style={{ flex: 2, minHeight: 48 }} onClick={confirmar}>{garcomFechaMesa ? "Confirmar checkout" : "Confirmar recebimento"} · {reais(totalMesa)}</button>
              <button className="secundario" style={{ minHeight: 48 }} onClick={() => setCheckoutGarcom(null)}>Voltar</button>
            </div>
            <small style={{ color: "#9ca3af" }}>O caixa só confere: sem dinheiro, confere e confirma; com dinheiro, informa o valor entregue pelo garçom e confirma o troco ou a diferença.</small>
          </div>;
        })()}
        <footer className="modal-rodape">
          {mesaAtual.estado === "aberta" && <>
            <button className="sucesso modal-confirmar" disabled={rascunho.length === 0} onClick={async () => {
              const dados = await confirmarPedido(mesaAtual.numero, rascunho);
              if (dados) fecharModalGarcom();
            }}>Confirmar pedido{rascunho.length > 0 ? ` · ${reais(totalRascunho)}` : ""}</button>
            {pedidosDaMesa.length === 0 && totalMesa === 0 ? <button className="secundario" onClick={async () => { const dados = await acaoGarcom({ acao: "checkout_mesa", numero: mesaAtual.numero, formas: [] }, `${nomeMesa(mesaAtual)} fechada sem itens; voltou a ficar livre`, `Quem está fechando ${estaComanda(mesaAtual.tipo)} sem itens?`); if (dados) fecharModalGarcom(); }}>Fechar mesa sem itens</button> : garcomPodeCheckout ? <button className="secundario" onClick={() => setCheckoutGarcom(checkoutGarcom?.numero === mesaAtual.numero ? null : { numero: mesaAtual.numero, forma: "dinheiro", valorForma: "", recebido: "", parciais: [] })}>{garcomFechaMesa ? "Checkout" : "Receber na mesa"}</button> : <span className="modal-rodape-nota">Checkout no caixa</span>}
          </>}
          {mesaAtual.estado === "checkout" && <span style={{ color: "#ffedd5", background: "#431407", border: "2px solid #ea580c", borderRadius: 12, padding: "8px 12px", fontWeight: 800, fontSize: 18, alignSelf: "center" }}>Aguardando o caixa fechar</span>}
          {mesaAtual.estado === "limpeza" && <button className="sucesso modal-confirmar" onClick={async () => { const dados = await acaoGarcom({ acao: "liberar_mesa", numero: mesaAtual.numero }, liberadaMensagem(mesaAtual), `Quem liberou ${estaComanda(mesaAtual.tipo)}?`); if (dados) fecharModalGarcom(); }}>{liberarBotao(mesaAtual.tipo)}</button>}
        </footer>
      </section>
    </div>;
  }


  const donoAtual = estado?.usuarios?.find((u: any) => u.id === estado.usuario.id);
  const aguardandoRestauracao = Boolean(estado?.sincronia?.restauracao_aguardando || estado?.sincronia?.restauracao_disponivel || estado?.sincronia?.restauracao_pendente);
  const mostrarPrimeiroUso = Boolean(estado && papel === "dono" && !aguardandoRestauracao && (primeiroUsoAberto === true || (primeiroUsoAberto === null && estado.config.primeiro_uso_concluido !== "sim" && typeof window !== "undefined" && !sessionStorage.getItem("codariafood-primeiro-uso-pulado"))));
  const modalRestauracaoPrimeiro = Boolean(estado?.sincronia?.restauracao_aguardando || estado?.sincronia?.restauracao_disponivel) && papel === "dono" && aba !== "config" ? <div className="modal-fundo" style={{ zIndex: 1100, placeItems: "center", padding: 12 }} role="dialog" aria-modal="true" aria-label="Cópia guardada na nuvem">
    <section className="cartao" style={{ width: "min(94vw, 560px)", padding: 24 }}>
      <h2 style={{ marginTop: 0 }}>Este computador é novo</h2>
      <p style={{ color: "#9ca3af", lineHeight: 1.6 }}>Antes de configurar o estabelecimento, confira a cópia guardada na nuvem{estado.sincronia?.restauracao_de ? ` de ${new Date(estado.sincronia.restauracao_de).toLocaleString("pt-BR")}` : ""}. Nada foi enviado deste computador para não sobrescrever a cópia antiga. Restaure a cópia escolhida ou confirme começar do zero; só depois o primeiro uso aparece.</p>
      <button onClick={() => { setAba("config"); setConfigSecao("codaria"); setAbrirCopiaNuvem((n) => n + 1); }}>Ver cópias e restaurar</button>
    </section>
  </div> : null;
  function abrirPrimeiroUso() {
    sessionStorage.removeItem("codariafood-primeiro-uso-pulado");
    setPrimeiroUso({ nome: estado.config.nome_estabelecimento === "CodariaFood" ? "" : estado.config.nome_estabelecimento || "", internas: String(estado.areas.find((a: any) => a.nome === "Interna")?.quantidade || 20), externas: String(estado.areas.find((a: any) => a.nome === "Externa")?.quantidade || 15), itemNome: "", itemPreco: "", itemCategoria: estado.categorias[0]?.id || "", itemCategoriaNova: "", donoNome: donoAtual?.nome === "Dono" ? "" : donoAtual?.nome || "", donoLogin: donoAtual?.login || "", donoSenha: "", donoPin: "" });
    setPrimeiroUsoPasso(0);
    setPrimeiroUsoAberto(true);
  }
  async function avancarPrimeiroUso() {
    setPrimeiroUsoAberto(true);
    if (primeiroUsoPasso === 0) {
      if (!primeiroUso.nome.trim()) return setErro("Informe o nome do estabelecimento");
      const dados = await agir({ acao: "salvar_config", config: { nome_estabelecimento: primeiroUso.nome.trim() } }, "Nome do estabelecimento salvo");
      if (dados) setPrimeiroUsoPasso(1);
    } else if (primeiroUsoPasso === 1) {
      const internas = Math.max(0, Math.min(500, Number(primeiroUso.internas) || 0));
      const externas = Math.max(0, Math.min(500, Number(primeiroUso.externas) || 0));
      const areaInterna = estado.areas.find((a: any) => a.nome === "Interna");
      const areaExterna = estado.areas.find((a: any) => a.nome === "Externa");
      if (areaInterna) { const dados = await agir({ acao: "salvar_area", id: areaInterna.id, nome: "Interna", numero_inicial: 1, quantidade: Math.max(1, internas), ativa: internas > 0 }, internas > 0 ? "Mesas internas configuradas" : "Área interna desligada"); if (!dados) return; }
      if (areaExterna) { const dados = await agir({ acao: "salvar_area", id: areaExterna.id, nome: "Externa", numero_inicial: internas + 1, quantidade: externas, ativa: externas > 0 }, externas > 0 ? "Mesas externas configuradas" : "Área externa desligada"); if (!dados) return; }
      setAviso("Mesas configuradas");
      setPrimeiroUsoPasso(2);
    } else if (primeiroUsoPasso === 2) {
      setPrimeiroUsoPasso(3);
    } else {
      if (primeiroUso.donoNome.trim() || primeiroUso.donoLogin.trim() || primeiroUso.donoSenha || primeiroUso.donoPin) {
        const dados = await agir({ acao: "salvar_usuario", id: estado.usuario.id, nome: primeiroUso.donoNome.trim() || donoAtual?.nome || "Dono", papel: "dono", pin: primeiroUso.donoPin, login: primeiroUso.donoLogin, senha: primeiroUso.donoSenha, ativo: true }, "Acesso do dono salvo");
        if (!dados) return;
      }
      const dados = await agir({ acao: "salvar_config", config: { primeiro_uso_concluido: "sim" } }, "Tudo pronto para começar");
      if (dados) { setPrimeiroUsoAberto(false); setAba("operacao"); }
    }
  }
  async function adicionarItemPrimeiroUso() {
    setPrimeiroUsoAberto(true);
    const preco = Math.round(Number(String(primeiroUso.itemPreco).replace(",", ".")) * 100);
    if (!primeiroUso.itemNome.trim() || !preco) return setErro("Informe nome e preço do item");
    let categoriaId = Number(primeiroUso.itemCategoria || estado.categorias[0]?.id);
    if (!categoriaId) {
      const nomeCategoria = String(primeiroUso.itemCategoriaNova || "").trim();
      if (!nomeCategoria) return setErro("Informe o nome da primeira categoria do cardápio");
      const criada = await agir({ acao: "salvar_categoria", nome: nomeCategoria }, "Categoria criada");
      if (!criada) return;
      categoriaId = Number(criada.categorias?.find((c: any) => String(c.nome).trim().toLowerCase() === nomeCategoria.toLowerCase())?.id || criada.categorias?.[criada.categorias.length - 1]?.id);
      if (!categoriaId) return setErro("Não foi possível criar a categoria; tente de novo");
    }
    const dados = await agir({ acao: "salvar_item", id: 0, categoria_id: categoriaId, nome: primeiroUso.itemNome.trim(), preco_centavos: preco, opcionais: "", retiradas: "" }, "Item adicionado ao cardápio");
    if (dados) setPrimeiroUso({ ...primeiroUso, itemNome: "", itemPreco: "" });
  }
  const modalPrimeiroUso = mostrarPrimeiroUso ? <div className="modal-fundo" style={{ zIndex: 1100, placeItems: "center", padding: 12 }} role="dialog" aria-modal="true" aria-label="Primeiro uso do CodariaFood">
    <section className="cartao modal-painel" style={{ width: "min(96vw, 680px)" }}>
      <div className="modal-painel-cabecalho">
        <div>
          <h2 style={{ margin: 0, fontSize: 24 }}>Bem-vindo ao CodariaFood</h2>
          <small style={{ color: "#9ca3af" }}>Passo {primeiroUsoPasso + 1} de 4 · dá para pular e voltar depois em Configurações</small>
        </div>
        <img src="/api/icone?tamanho=512" alt="" width={48} height={48} style={{ borderRadius: 12 }} />
      </div>
      <div className="modal-painel-corpo">
        {primeiroUsoPasso === 0 && <div>
          <label>Nome do estabelecimento<input autoFocus placeholder="Ex.: Restaurante da Praça" value={primeiroUso.nome} onChange={(e) => setPrimeiroUso({ ...primeiroUso, nome: e.target.value })} /></label>
          <p style={{ color: "#9ca3af" }}>Aparece nas telas, na comanda do cliente e no recibo.</p>
        </div>}
        {primeiroUsoPasso === 1 && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
          <label>Mesas na área interna<input inputMode="numeric" value={primeiroUso.internas} onChange={(e) => setPrimeiroUso({ ...primeiroUso, internas: e.target.value.replace(/\D/g, "") })} /></label>
          <label>Mesas na área externa<input inputMode="numeric" value={primeiroUso.externas} onChange={(e) => setPrimeiroUso({ ...primeiroUso, externas: e.target.value.replace(/\D/g, "") })} /></label>
          <p style={{ color: "#9ca3af", gridColumn: "1 / -1" }}>A numeração continua de uma área para a outra. Dá para mudar depois em Configurações, Mesas e áreas.</p>
        </div>}
        {primeiroUsoPasso === 2 && <div>
          <p style={{ color: "#9ca3af", marginTop: 0 }}>Adicione os primeiros itens do cardápio. Hoje há {estado.itens.length} item(ns) cadastrados.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
            {estado.categorias.length > 0 ? <label>Categoria<select value={primeiroUso.itemCategoria || estado.categorias[0]?.id || ""} onChange={(e) => setPrimeiroUso({ ...primeiroUso, itemCategoria: e.target.value })}>{estado.categorias.map((c: any) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label> : <label>Primeira categoria<input placeholder="Ex.: Pratos" value={primeiroUso.itemCategoriaNova || ""} onChange={(e) => setPrimeiroUso({ ...primeiroUso, itemCategoriaNova: e.target.value })} /></label>}
            <label>Nome do item<input placeholder="Ex.: Xis salada" value={primeiroUso.itemNome} onChange={(e) => setPrimeiroUso({ ...primeiroUso, itemNome: e.target.value })} /></label>
            <label>Preço em reais<input inputMode="decimal" placeholder="28,00" value={primeiroUso.itemPreco} onChange={(e) => setPrimeiroUso({ ...primeiroUso, itemPreco: e.target.value })} /></label>
          </div>
          <button className="secundario" style={{ marginTop: 14 }} onClick={adicionarItemPrimeiroUso}>Adicionar item</button>
        </div>}
        {primeiroUsoPasso === 3 && <div>
          <p style={{ color: "#9ca3af", marginTop: 0 }}>Crie seu acesso de dono. O identificador pode ser e-mail, apelido ou celular. A equipe você cadastra depois em Equipe.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
            <label>Seu nome<input placeholder="Ex.: Maria" value={primeiroUso.donoNome} onChange={(e) => setPrimeiroUso({ ...primeiroUso, donoNome: e.target.value })} /></label>
            <label>Usuário, e-mail, apelido ou celular<input placeholder="Ex.: maria.dono" value={primeiroUso.donoLogin} onChange={(e) => setPrimeiroUso({ ...primeiroUso, donoLogin: mascaraIdentificador(e.target.value) })} /></label>
            <label>Senha<input type="password" autoComplete="off" name="codariafood-primeiro-uso-senha" data-lpignore="true" data-1p-ignore="true" placeholder="Pelo menos 6 caracteres" value={primeiroUso.donoSenha} onChange={(e) => setPrimeiroUso({ ...primeiroUso, donoSenha: e.target.value })} /></label>
            <label>Novo PIN, se quiser trocar<input inputMode="numeric" type="password" autoComplete="one-time-code" name="codariafood-pin-dono" data-lpignore="true" data-1p-ignore="true" value={primeiroUso.donoPin} onChange={(e) => setPrimeiroUso({ ...primeiroUso, donoPin: e.target.value.replace(/\D/g, "") })} /></label>
          </div>
        </div>}
        <div style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap" }}>
          {primeiroUsoPasso > 0 && <button className="secundario" onClick={() => setPrimeiroUsoPasso(primeiroUsoPasso - 1)}>Voltar</button>}
          <button onClick={avancarPrimeiroUso}>{primeiroUsoPasso === 3 ? "Concluir e abrir a Operação" : "Continuar"}</button>
          <button className="secundario" onClick={async () => { sessionStorage.setItem("codariafood-primeiro-uso-pulado", "1"); setPrimeiroUsoAberto(false); await agir({ acao: "salvar_config", config: { primeiro_uso_concluido: "sim" } }, "Primeiro uso pulado; dá para voltar em Configurações"); }}>Pular por agora</button>
        </div>
      </div>
    </section>
  </div> : null;

  const ctx = { configSecao, abrirCopiaNuvem, abrirPrimeiroUso, abrirCozinha, avisoCozinhaAtivo, silenciarSomCozinha, estado, papel, aba, setAba, fila, pedidoAtual, setPedidoSelecionado, itensDoPedido, marcos, agir, estadosPedido, minutos, cartaoPedido, mesasVisiveis, mesaSelecionada, setMesaSelecionada, setRascunho, setItemMontando, mesaAtual, totalMesa, mostrarComanda, pedidosDaMesa, montadorPedido, abrirNovoPedidoPdv, modalNovoPedidoPdv, reais, hora, estadosMesa, areas, setAreas, item, setItem, categoria, setCategoria, config, setConfig, pessoa, setPessoa, papeis, modalMesaGarcom, abrirCheckoutPdv, acaoGarcom, painelGarcom: estado.usuario.metodo === "ponto_fixo", imprimirComandaMesa, nomeMesa, estadoNome, aguardandoNome, liberarBotao, liberadaMensagem, abrirBotao, referenciaComanda, controlaEstoque, rotuloEstoque };

  const secoesNav: [string, string][] = dono
    ? [["operacao", "Operação"], ["financeiro", "Financeiro"], ["relatorios", "Relatórios"], ["cardapio", "Cardápio"], ["equipe", "Equipe"], ["config", "Configurações"]]
    : cozinha ? [["operacao", "Cozinha"]]
      : garcom ? [["operacao", "Comandas abertas"], ["cardapio", "Cardápio"]]
        : [["operacao", "Operação"], ["caixa", "Caixa"], ["cardapio", "Cardápio"]];
  const nomeCasa = estado.config.nome_estabelecimento?.trim() || "CodariaFood";
  const tituloSecao = secoesNav.find(([valor]) => valor === aba)?.[1] || "Operação";
  const subtitulo = cozinha ? "Fila de pedidos · digite o número e Enter" : garcom && estado.usuario.metodo === "ponto_fixo" ? "Ponto fixo sem garçom logado · seu PIN confirma e entrega" : garcom ? "Mesas, balcão e entregas abertas, sem poluição" : dono ? "Operação, financeiro e configurações do restaurante" : "PDV do caixa · digite o número da mesa e Enter";
  return (<>
    <main className="shell">
      {!cozinha && <aside className="sidebar">
        <div className="sidebar-marca">
          <img src="/api/icone?tamanho=512" alt="" width={44} height={44} style={{ borderRadius: 12, display: "block", marginBottom: 8 }} />
          <strong>{nomeCasa}{estado.versao_sistema ? <span style={{ color: "#94a3b8", fontSize: 12, fontWeight: 600 }}> · v{estado.versao_sistema}</span> : null}</strong>
          <small>{estado.usuario.metodo === "ponto_fixo" ? "CodariaFood · Ponto fixo · sem garçom logado" : `CodariaFood · ${papeis[papel]} · ${estado.usuario.nome}`}</small>
        </div>
        <nav className="sidebar-nav" aria-label="sec">
          {secoesNav.map(([valor, nome]) => <div key={valor}>
            <button className={aba === valor ? "ativo" : ""} onClick={() => setAba(valor)}><Icone nome={cozinha ? "cozinha" : valor} />{nome}{valor === "config" && dono ? <span style={{ marginLeft: "auto" }}>{aba === "config" ? "▾" : "▸"}</span> : null}</button>
            {valor === "config" && dono && aba === "config" && <div className="sidebar-submenu">
              {[["restaurante", "Meu restaurante"], ["dinheiro", "Dinheiro"], ["equipe", "Equipe e avisos"], ["codaria", "Só a Codaria"]].map(([secao, rotulo]) => <button key={secao} className={configSecao === secao ? "ativo" : ""} onClick={() => setConfigSecao(secao)}>{rotulo}</button>)}
            </div>}
          </div>)}
        </nav>
        <p className="sidebar-rodape">{cozinha ? "Digite o número do pedido e Enter para preparar. De novo para finalizar." : estado.usuario.metodo === "ponto_fixo" ? "Monte o pedido e confirme com seu PIN. O painel fica aberto para o próximo garçom." : garcom ? "Pedido pronto aparece aqui e na comanda." : "Digite o número da mesa e Enter na Operação para abrir direto."}<br />CodariaFood{estado.versao_sistema ? ` v${estado.versao_sistema}` : ""} · servidor local do caixa · {new Date(agora).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</p>
      </aside>}
      <div className="conteudo-wrap">
        <header className="topbar">
          <div className="topbar-titulo">
            <strong>{nomeCasa}{estado.versao_sistema ? <span style={{ color: "#94a3b8", fontSize: 12, fontWeight: 600 }}> · v{estado.versao_sistema}</span> : null}</strong>
            <small>{tituloSecao} · {subtitulo}</small>
          </div>
          <div className="topbar-usuario">
            <span className="avatar" aria-hidden="true">{(estado.usuario.nome || "?").trim().charAt(0).toUpperCase()}</span>
            <span className="botoes-tela">
              <button type="button" title="Diminuir o tamanho da interface" aria-label="Diminuir o tamanho da interface" onClick={() => aplicarZoom(zoomUi - 0.15)}>−</button>
              <span title="Tamanho da interface neste computador">{Math.round(zoomUi * 100)}%</span>
              <button type="button" title="Aumentar o tamanho da interface" aria-label="Aumentar o tamanho da interface" onClick={() => aplicarZoom(zoomUi + 0.15)}>+</button>
              <button type="button" onClick={alternarTelaCheia}>{telaCheia ? "Sair da tela cheia" : "Tela cheia"}</button>
            </span>
            <button className="botao-sair" onClick={sair}><Icone nome="sair" />{estado.usuario.metodo === "ponto_fixo" ? "Fechar painel" : "Sair"}</button>
            {dono && ["localhost", "127.0.0.1"].includes(window.location.hostname) && <button className="botao-encerrar" onClick={encerrarSistema}>Encerrar</button>}
          </div>
        </header>
        <div className={garcom ? "conteudo conteudo-rolagem" : "conteudo"}>
          {erro && <p className="cartao alerta alerta-erro" role="alert">{erro}</p>}
          {aviso && <p className="cartao alerta alerta-info">{aviso}</p>}
          {dono && estado.assinatura && ["vencendo", "atrasada", "suspensa", "cancelada"].includes(estado.assinatura.estado) && <p className={`cartao alerta ${estado.assinatura.estado === "vencendo" ? "alerta-aviso" : "alerta-erro"}`} role="alert">
            {estado.assinatura.estado === "suspensa" ? "Assinatura suspensa por atraso: novas comandas bloqueadas, as abertas podem ser encerradas e os dados estão guardados. Pague em Configurações → Assinatura CodariaFood." : estado.assinatura.estado === "cancelada" ? "Assinatura cancelada: novas comandas bloqueadas, os dados continuam guardados. Fale com a Codaria para reativar." : estado.assinatura.estado === "atrasada" ? `Mensalidade CodariaFood atrasada há ${estado.assinatura.dias_atraso} dia(s). Pague para evitar a suspensão após ${estado.assinatura.dias_suspensao} dias.` : `Mensalidade CodariaFood vence em ${estado.assinatura.dias_para_vencer} dia(s).`}
          </p>}
          {(dono || papel === "recepcionista") && estado.mesas.filter((mesa: any) => mesa.tipo === "entrega" && mesa.estado !== "livre" && mesa.entrega_estado === "preparando" && mesa.pedidos_prontos > 0).map((mesa: any) => {
            const chave = `${mesa.numero}:${estado.pedidos.filter((pedido: any) => pedido.mesa_numero === mesa.numero && pedido.estado === "finalizado").map((pedido: any) => pedido.id).join(",")}`;
            if (entregasCientes.includes(chave)) return null;
            return <section key={chave} className="cartao alerta" role="alert" style={{ borderColor: "rgba(52,211,153,.65)", background: "#052e22", marginBottom: 12 }}>
              <strong style={{ fontSize: 20, color: "#6ee7b7" }}>Entrega pronta: {nomeMesa(mesa)}</strong>
              <p style={{ color: "#d1fae5", margin: "6px 0 12px", lineHeight: 1.5 }}>{mesa.pedidos_prontos} pedido(s) pronto(s) na cozinha{mesa.cliente_endereco ? ` · ${mesa.cliente_endereco}` : ""}. Confira e mande para entrega.</p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button className="sucesso" onClick={async () => { const dados = await agir({ acao: "entrega_estado", numero: mesa.numero, entrega_estado: "saiu" }, `${nomeMesa(mesa)} saiu para entrega`); if (dados) setEntregasCientes((atual) => [...atual, chave]); }}>Saiu para entrega</button>
                <button className="secundario" onClick={() => { setAba("operacao"); setMesaSelecionada(mesa.numero); }}>Abrir comanda</button>
                <button className="secundario" onClick={() => setEntregasCientes((atual) => [...atual, chave])}>Ciente</button>
              </div>
            </section>;
          })}
          {(dono || papel === "recepcionista") && estado.mesas.some((mesa: any) => mesa.aguardando_pagamento_pdv === 1) && <section className="cartao mesa-piscando-pdv" role="alert" style={{ marginBottom: 12, flex: "0 1 auto" }}>
            <strong style={{ fontSize: 21 }}>💳 {estado.mesas.filter((mesa: any) => mesa.aguardando_pagamento_pdv === 1).map((mesa: any) => `Mesa ${mesa.numero}${mesa.cliente_nome ? ` (${mesa.cliente_nome}${mesa.cliente_telefone ? ` · ${mesa.cliente_telefone}` : ""})` : ""} · ${reais(mesa.checkout_total_centavos || mesa.total_centavos || 0)}`).join("  |  ")}</strong>
            <p style={{ margin: "6px 0 0", fontWeight: 800 }}>Fechada pelo cliente no tablet, aguardando pagamento no PDV. O aviso só limpa ao concluir o pagamento ou reabrir a mesa.</p>
            <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
              {estado.mesas.filter((mesa: any) => mesa.aguardando_pagamento_pdv === 1).map((mesa: any) => <span key={mesa.numero} style={{ display: "flex", gap: 8 }}>
                <button className="sucesso" onClick={() => { setMesaSelecionada(mesa.numero); abrirCheckoutPdv(mesa.numero); }}>Receber Mesa {mesa.numero}</button>
                <button className="secundario" onClick={() => agir({ acao: "reabrir_mesa", numero: mesa.numero }, `Mesa ${mesa.numero} reaberta`)}>Reabrir Mesa {mesa.numero}</button>
              </span>)}
              {!alarmeSilenciado && <button className="secundario" onClick={() => setAlarmeSilenciado(true)}>Silenciar alarme</button>}
            </div>
          </section>}
          {papel !== "cozinha" && estado.mesas.some((mesa: any) => mesa.chamado_garcom_em) && <section className="cartao" role="alert" style={{ marginBottom: 12, flex: "0 1 auto", borderColor: "rgba(245,158,11,.8)", background: "#451a03" }}>
            <strong style={{ color: "#fde68a", fontSize: 20 }}>🔔 Cliente chamando o garçom: {estado.mesas.filter((mesa: any) => mesa.chamado_garcom_em).map((mesa: any) => `Mesa ${mesa.numero}${mesa.cliente_nome ? ` (${mesa.cliente_nome})` : ""}`).join(", ")}</strong>
            <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
              {estado.mesas.filter((mesa: any) => mesa.chamado_garcom_em).map((mesa: any) => <button key={mesa.numero} className="secundario" onClick={() => agir({ acao: "atender_chamado", numero: mesa.numero }, `Chamado da Mesa ${mesa.numero} atendido`)}>Atendi a Mesa {mesa.numero}</button>)}
            </div>
          </section>}
          {semConexao && <section className="cartao" role="alert" style={{ marginBottom: 12, flex: "0 1 auto", borderColor: "rgba(248,113,113,.8)", background: "#450a0a" }}>
            <strong style={{ color: "#fca5a5", fontSize: 20 }}>{ehCaixaLocal() ? "Servidor local deste caixa não respondeu" : "Sem conexão com o caixa"}</strong>
            <p style={{ color: "#fecaca", margin: "6px 0 0", fontWeight: 700, lineHeight: 1.5 }}>
              {ehCaixaLocal()
                ? "Isto não é falta de internet nem de Wi-Fi: o programa do caixa demorou ou está reiniciando/atualizando. Esta tela está tentando de novo sozinha a cada poucos segundos e volta sem fechar nem logar de novo; não precisa apertar F5. Se passar de um minuto, veja data/codariafood.log. Não lance de novo o que já foi confirmado sem conferir a lista."
                : papel === "cozinha"
                  ? "A fila abaixo pode estar desatualizada: pedido novo não aparece e preparo/pronto não confirma até a conexão voltar. Não apague nada; quando voltar, atualiza sozinho."
                  : "Pedidos lançados agora ficam guardados neste aparelho e a cozinha ainda não recebeu. Continue atendendo: quando o Wi-Fi voltar, sincroniza sozinho, sem duplicar."}
            </p>
          </section>}
          {(dono || papel === "recepcionista") && (estado.pedidos_conflito?.length ?? 0) > 0 && <section className="cartao conflito-offline" role="alert" style={{ borderColor: "rgba(248,113,113,.8)", background: "#450a0a" }}>
            <h2 style={{ margin: "0 0 8px", color: "#fca5a5", fontSize: 22 }}>⚠️ {estado.pedidos_conflito.length} pedido(s) offline para decisão do caixa</h2>
            <p style={{ color: "#fecaca", margin: "0 0 12px", fontWeight: 700 }}>Chegaram da fila offline do garçom, mas a comanda mudou no meio-tempo. A cozinha ainda não recebeu. Aprove para lançar (reabre a comanda se precisar) ou descarte com registro.</p>
            <div className="conflito-offline-lista">
              {estado.pedidos_conflito.map((conflito: any) => <div key={conflito.id} style={{ background: "#1e293b", borderRadius: 14, padding: 14 }}>
                <strong>{nomeComanda(conflito.mesa_numero)} · lançado às {hora(conflito.feito_em)}{conflito.garcom_nome ? ` por ${conflito.garcom_nome}` : ""}</strong>
                <div style={{ color: "#d1d5db", marginTop: 6 }}>{(conflito.itens || []).map((linha: any) => `${linha.quantidade}× ${linha.nome}`).join(" · ")}</div>
                <p style={{ color: "#fca5a5", fontWeight: 700, margin: "8px 0 0" }}>{conflito.motivo}</p>
                <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
                  <button className="sucesso" onClick={() => agir({ acao: "aprovar_conflito", conflito_id: conflito.id }, `Pedido ${nomeComanda(conflito.mesa_numero)} aprovado e enviado para a cozinha`)}>Aprovar e lançar</button>
                  <button className="perigo" onClick={() => agir({ acao: "descartar_conflito", conflito_id: conflito.id }, `Pedido em conflito ${nomeComanda(conflito.mesa_numero)} descartado com registro`)}>Descartar</button>
                </div>
              </div>)}
            </div>
          </section>}
          {filaOffline.length > 0 && <section className="cartao" style={{ marginBottom: 12, flex: "0 1 auto", maxHeight: "26dvh", overflowY: "auto", borderColor: "rgba(251,191,36,.7)", background: "#451a03" }}>
            <h2 style={{ margin: "0 0 8px", color: "#fcd34d", fontSize: 22 }}>⏳ {filaOffline.length} pedido(s) aguardando envio</h2>
            <p style={{ color: "#fde68a", margin: "0 0 12px", fontWeight: 700 }}>A cozinha ainda não recebeu. Chegue perto do caixa ou volte ao Wi-Fi do estabelecimento: sincroniza sozinho, com o horário original do pedido.</p>
            <div style={{ display: "grid", gap: 10 }}>
              {filaOffline.map((item: any) => <div key={item.cliente_uuid} style={{ background: "#1e293b", borderRadius: 14, padding: 14 }}>
                <strong>{item.tipo === "abrir_mesa" ? `Abertura ${nomeComanda(item.numero)}` : nomeComanda(item.numero)} · lançado às {hora(item.feito_em)}</strong>
                <div style={{ color: "#d1d5db", marginTop: 6 }}>{item.tipo === "abrir_mesa" ? "Abertura da comanda aguardando o caixa" : item.itens.map((linha: any) => `${linha.quantidade}× ${linha.nome}`).join(" · ")}</div>
                {item.erro && <p style={{ color: "#fca5a5", fontWeight: 700, margin: "8px 0 0" }}>{item.erro}. Confira a comanda e, se já lançou no papel, descarte este item.</p>}
                <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
                  <button className="secundario" onClick={async () => {
              const pendenteLogin = filaOffline.find((item) => item.login_garcom && !item.erro);
              if (pendenteLogin && !modoDemo) {
                await pedirPin("Enviar pedidos guardados", "Informe seu usuário e senha de garçom para enviar os pedidos guardados neste aparelho. A senha não fica guardada.", async (identificacao) => { credencialFilaRef.current = identificacao; await sincronizarFila(); credencialFilaRef.current = null; return { dados: { ok: true } }; });
              } else sincronizarFila();
            }}>Tentar enviar agora</button>
                  <button className="perigo" onClick={() => guardarFila(filaOffline.filter((atual: any) => atual.cliente_uuid !== item.cliente_uuid))}>Descartar</button>
                </div>
              </div>)}
            </div>
          </section>}

          {numeroDigitado && (() => {
            const numero = Number(numeroDigitado);
            const mesaDigitada = cozinha ? null : estado.mesas.find((m: any) => m.numero === numero);
            const inexistente = !cozinha && (!mesaDigitada || (mesaDigitada.tipo === "mesa" && mesaDigitada.area_ativa === 0));
            return <div style={{ position: "fixed", inset: 0, background: "rgba(3,7,18,.72)", display: "grid", placeItems: "center", zIndex: 50, pointerEvents: "none" }}>
            <div className="cartao" style={{ textAlign: "center", padding: "34px 54px", border: inexistente ? "3px solid #ef4444" : undefined, background: inexistente ? "#450a0a" : undefined }}>
              <div style={{ color: inexistente ? "#fca5a5" : "#9ca3af", fontWeight: 700 }}>{cozinha ? "Pedido" : "Mesa"}</div>
              <div style={{ fontSize: 96, fontWeight: 800, lineHeight: 1.1, color: inexistente ? "#ef4444" : undefined }}>{numeroDigitado}</div>
              <div style={{ color: inexistente ? "#fca5a5" : "#9ca3af", fontWeight: inexistente ? 800 : undefined }}>{inexistente ? (mesaDigitada ? "Área desligada · Enter não abre · Esc para cancelar" : "Mesa não existe · Enter não abre · Esc para cancelar") : "Enter para abrir · Esc para cancelar"}</div>
            </div>
          </div>;
          })()}

          {cozinha ? <TelaCozinha ctx={ctx} /> : garcom ? <TelaGarcom ctx={ctx} /> : <TelaDono ctx={ctx} />}
          {checkoutPdv && mesaAtual && checkoutPdv.numero === mesaAtual.numero && <div className="modal-fundo" style={{ zIndex: 80, placeItems: "center", padding: 12 }} role="dialog" aria-modal="true" aria-label={`Checkout de ${nomeMesa(mesaAtual)}`} onClick={fecharCheckoutPdv}>
            <section className="cartao checkout-pdv" onClick={(e) => e.stopPropagation()}>
              <div className="checkout-cabecalho">
                <h2 style={{ margin: 0, fontSize: 24 }}>Checkout · {nomeMesa(mesaAtual)}</h2>
                <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <span className="selo" style={{ color: estadosMesa[mesaAtual.estado].cor, background: estadosMesa[mesaAtual.estado].fundo, fontSize: 13, padding: "6px 12px" }}>{estadoNome(mesaAtual.estado, mesaAtual.tipo)}</span>
                  <button className="secundario" data-checkout-fechar="true" tabIndex={-1} aria-label="Voltar" onClick={fecharCheckoutPdv} style={{ minWidth: 40, minHeight: 40, fontSize: 17, padding: 6 }}>✕</button>
                </span>
              </div>
              {pedidosDaMesa.some((p: any) => p.estado !== "entregue") && mesaAtual.tipo === "mesa" && <p style={{ color: "#fca5a5", fontWeight: 800, margin: "8px 0 0", flex: "0 0 auto" }}>Há pedido ainda não entregue nesta mesa. Entregue antes de finalizar o checkout.</p>}
              {pedidosDaMesa.some((p: any) => p.estado !== "entregue") && mesaAtual.tipo !== "mesa" && <div role="alert" style={{ color: "#fde68a", background: "#451a03", border: "1px solid rgba(245,158,11,.55)", borderRadius: 12, padding: "10px 12px", marginTop: 8, flex: "0 0 auto" }}>
                <strong>Atenção: há pedido ainda não entregue {rotuloTipo(mesaAtual).nesta}.</strong>
                <label style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8, fontWeight: 700, cursor: "pointer" }}>
                  <input type="checkbox" checked={Boolean(checkoutPdv.confirmouPendente)} onChange={(e) => setCheckoutPdv({ ...checkoutPdv, confirmouPendente: e.target.checked })} style={{ width: 22, height: 22 }} />
                  Sei que ainda não foi entregue e quero finalizar o checkout mesmo assim
                </label>
              </div>}
              {erro && !(pedidosDaMesa.some((p: any) => p.estado !== "entregue") && mesaAtual.tipo === "mesa") && <p style={{ color: "#fca5a5", fontWeight: 800, margin: "8px 0 0", flex: "0 0 auto" }}>{erro}</p>}
              <div className="checkout-corpo">
                <div className="checkout-coluna">
                  <h3 className="checkout-titulo">{rotuloTipo(mesaAtual).itens}</h3>
                  {linhasCheckout.length === 0 && <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum item lançado {rotuloTipo(mesaAtual).nesta} ainda.</p>}
                  <div className="checkout-itens">
                    {linhasCheckout.map((linha: any, indice: number) => <div key={indice} className="checkout-linha">
                      <span><strong>{linha.quantidade}× {linha.nome}</strong>{linha.adicionado && <span style={{ color: "#6ee7b7", fontWeight: 800 }}> · adicionado</span>}<br /><small style={{ color: "#9ca3af" }}>{reais(linha.preco_centavos)} cada</small></span>
                      <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <strong>{reais(linha.preco_centavos * linha.quantidade)}</strong>
                        {linha.adicionado && <>
                          <button className="secundario checkout-mini" aria-label="Diminuir" onClick={() => setCheckoutPdv({ ...checkoutPdv, itensAdicionados: checkoutPdv.itensAdicionados.map((l: any, i: number) => i === linha.indiceAdicionado ? { ...l, quantidade: Math.max(1, l.quantidade - 1) } : l) })}>−</button>
                          <button className="secundario checkout-mini" aria-label="Aumentar" onClick={() => setCheckoutPdv({ ...checkoutPdv, itensAdicionados: checkoutPdv.itensAdicionados.map((l: any, i: number) => i === linha.indiceAdicionado ? { ...l, quantidade: Math.min(99, l.quantidade + 1) } : l) })}>+</button>
                          <button className="perigo checkout-mini" onClick={() => setCheckoutPdv({ ...checkoutPdv, itensAdicionados: checkoutPdv.itensAdicionados.filter((_: any, i: number) => i !== linha.indiceAdicionado) })}>Excluir</button>
                        </>}
                      </span>
                    </div>)}
                  </div>
                  <h3 className="checkout-titulo">Adicionar item do cardápio</h3>
                  {(() => {
                    const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
                    const busca = semAcento(checkoutPdv.buscaItem || "");
                    const filtrados = estado.itens.filter((i: any) => !busca || semAcento(i.nome).includes(busca));
                    const indiceSel = Math.min(checkoutPdv.indiceBusca || 0, Math.max(0, filtrados.length - 1));
                    const adicionar = (i: any) => {
                      const existente = checkoutPdv.itensAdicionados.findIndex((l: any) => l.item_id === i.id);
                      const itensAdicionados = existente >= 0 ? checkoutPdv.itensAdicionados.map((l: any, indice: number) => indice === existente ? { ...l, quantidade: Math.min(99, l.quantidade + 1) } : l) : [...checkoutPdv.itensAdicionados, { item_id: i.id, nome: i.nome, preco_centavos: i.preco_centavos, quantidade: 1 }];
                      setCheckoutPdv({ ...checkoutPdv, itensAdicionados, buscaItem: "", indiceBusca: 0 });
                    };
                    return <>
                      <input placeholder="Pesquisar item do cardápio..." value={checkoutPdv.buscaItem || ""} onChange={(e) => setCheckoutPdv({ ...checkoutPdv, buscaItem: e.target.value, indiceBusca: 0 })} onKeyDown={(e) => {
                        if (e.key === "ArrowDown") { e.preventDefault(); setCheckoutPdv({ ...checkoutPdv, indiceBusca: Math.min(filtrados.length - 1, indiceSel + 1) }); }
                        else if (e.key === "ArrowUp") { e.preventDefault(); setCheckoutPdv({ ...checkoutPdv, indiceBusca: Math.max(0, indiceSel - 1) }); }
                        else if (e.key === "Enter" && filtrados[indiceSel]) { e.preventDefault(); adicionar(filtrados[indiceSel]); }
                      }} style={{ marginBottom: 8 }} />
                      <div className="checkout-cardapio">
                        {filtrados.length === 0 && <p style={{ color: "#9ca3af", margin: 0 }}>Nenhum item encontrado. Use o item avulso abaixo.</p>}
                        {filtrados.map((i: any, indice: number) => <button key={i.id} className={indice === indiceSel && busca ? "" : "secundario"} onMouseEnter={() => setCheckoutPdv({ ...checkoutPdv, indiceBusca: indice })} onClick={() => adicionar(i)}>{i.nome}<br /><small style={{ color: "#a78bfa", fontWeight: 800 }}>{reais(i.preco_centavos)}</small></button>)}
                      </div>
                    </>;
                  })()}
                  <h3 className="checkout-titulo">Item avulso</h3>
                  <div className="checkout-avulso">
                    <label className="checkout-campo">Nome<input value={checkoutPdv.avulsoNome} onChange={(e) => setCheckoutPdv({ ...checkoutPdv, avulsoNome: e.target.value })} placeholder="Ex.: taxa de entrega" /></label>
                    <label className="checkout-campo">Preço em reais<input inputMode="decimal" placeholder="0,00" value={checkoutPdv.avulsoPreco} onChange={(e) => setCheckoutPdv({ ...checkoutPdv, avulsoPreco: e.target.value })} /></label>
                    <button className="secundario" onClick={() => {
                      const preco = paraCentavos(checkoutPdv.avulsoPreco);
                      if (!checkoutPdv.avulsoNome.trim() || !preco) { setErro("Item avulso precisa de nome e preço válido"); return; }
                      setErro("");
                      setCheckoutPdv({ ...checkoutPdv, avulsoNome: "", avulsoPreco: "", itensAdicionados: [...checkoutPdv.itensAdicionados, { item_id: null, nome: checkoutPdv.avulsoNome.trim(), preco_centavos: preco, quantidade: 1 }] });
                    }}>Adicionar avulso</button>
                  </div>
                </div>
                <div className="checkout-coluna">
                  <div className="checkout-dupla">
                    <label className="checkout-campo">Desconto em reais<input inputMode="decimal" placeholder="0,00" value={checkoutPdv.desconto} onChange={(e) => setCheckoutPdv({ ...checkoutPdv, desconto: e.target.value })} /></label>
                    <label className="checkout-campo">Acréscimo em reais<input inputMode="decimal" placeholder="0,00" value={checkoutPdv.acrescimo} onChange={(e) => setCheckoutPdv({ ...checkoutPdv, acrescimo: e.target.value })} /></label>
                  </div>
                  {checkoutPdv.conferenciaGarcom && (() => {
                    const dinheiro = parciaisCheckout.find((parte: any) => parte.forma === "dinheiro");
                    const recebidoGarcom = paraCentavos(checkoutPdv.recebidoGarcom);
                    const diferenca = dinheiro && recebidoGarcom !== null ? recebidoGarcom - dinheiro.valor_centavos : null;
                    return <div role="alert" style={{ color: "#ffedd5", background: "#431407", border: "1px solid rgba(249,115,22,.6)", borderRadius: 12, padding: "10px 12px", marginBottom: 10 }}>
                      <strong>Conferência do recebimento do garçom{mesaAtual.checkout_por_nome ? ` (${mesaAtual.checkout_por_nome})` : ""}:</strong> {parciaisCheckout.map((parte: any) => `${{ dinheiro: "Dinheiro", cartao: "Cartão", cartao_credito: "Crédito", cartao_debito: "Débito", pix: "Pix" }[parte.forma as string] || parte.forma} ${reais(parte.valor_centavos)}`).join(" · ")}.
                      {dinheiro ? <span> Confira o dinheiro entregue, informe o valor recebido e confirme.</span> : <span> Sem dinheiro: só confira e confirme.</span>}
                      {dinheiro && <label className="checkout-campo" style={{ marginTop: 8 }}>Valor em dinheiro recebido do garçom<input inputMode="decimal" placeholder="0,00" value={checkoutPdv.recebidoGarcom} onChange={(e) => setCheckoutPdv({ ...checkoutPdv, recebidoGarcom: e.target.value })} /></label>}
                      {dinheiro && <p style={{ margin: "8px 0 0", fontWeight: 800, color: diferenca === null ? "#fca5a5" : diferenca >= 0 ? "#6ee7b7" : "#fca5a5" }}>{diferenca === null ? "Informe o valor recebido do garçom" : diferenca > 0 ? `Troco/sobra: ${reais(diferenca)}` : diferenca < 0 ? `Diferença: faltam ${reais(-diferenca)} do dinheiro do garçom` : "Dinheiro confere, sem diferença"}</p>}
                    </div>;
                  })()}
                  <h3 className="checkout-titulo">Pagamento{parciaisCheckout.length > 0 ? ` · restante ${reais(Math.max(0, restanteCheckout))}` : ""}</h3>
                  {parciaisCheckout.length > 0 && <div className="checkout-parciais">
                    {parciaisCheckout.map((parte: any, indice: number) => <div key={indice} className="checkout-linha" style={{ padding: "5px 10px", fontSize: 14 }}>
                      <span><strong>{{ dinheiro: "Dinheiro", cartao: "Cartão", cartao_credito: "Cartão de crédito", cartao_debito: "Cartão de débito", pix: "Pix" }[parte.forma as string] || parte.forma}</strong>{parte.forma === "dinheiro" && parte.recebido_centavos > parte.valor_centavos ? ` · troco ${reais(parte.recebido_centavos - parte.valor_centavos)}` : ""}</span>
                      <span style={{ display: "flex", gap: 6, alignItems: "center" }}><strong>{reais(parte.valor_centavos)}</strong><button className="perigo checkout-mini" aria-label="Remover parte" onClick={() => setCheckoutPdv({ ...checkoutPdv, parciais: parciaisCheckout.filter((_: any, i: number) => i !== indice) })}>✕</button></span>
                    </div>)}
                  </div>}
                  {!conferenciaCompleta && <>
                  <div style={{ display: "flex", gap: 8 }}>
                    {[["dinheiro", "1 · Dinheiro"], ["cartao", checkoutPdv.forma === "cartao_credito" ? "2 · Crédito" : checkoutPdv.forma === "cartao_debito" ? "2 · Débito" : "2 · Cartão"], ["pix", "3 · Pix"]].map(([valor, nome]) => <button key={valor} className={(valor === "cartao" ? checkoutPdv.forma.startsWith("cartao") : checkoutPdv.forma === valor) ? "" : "secundario"} style={{ flex: 1, fontSize: 15, padding: "9px 8px", height: 46, minHeight: 46 }} onClick={() => { if (valor === "cartao") setModalCartaoAberto(true); else { setCheckoutPdv({ ...checkoutPdv, forma: valor }); window.setTimeout(() => document.getElementById(valor === "dinheiro" ? "checkout-recebido" : "checkout-valor-forma")?.focus(), 0); } }}>{nome}</button>)}
                  </div>
                  <div className="checkout-dupla" style={{ alignItems: "end" }}>
                    <label className="checkout-campo">Valor nesta forma, em reais<input id="checkout-valor-forma" inputMode="decimal" placeholder={reais(Math.max(0, restanteCheckout)).replace("R$", "").trim()} value={checkoutPdv.valorForma} onChange={(e) => setCheckoutPdv({ ...checkoutPdv, valorForma: e.target.value })} /></label>
                    {checkoutPdv.forma === "dinheiro" ? <label className="checkout-campo">Recebido em dinheiro<input id="checkout-recebido" inputMode="decimal" placeholder="0,00" value={checkoutPdv.recebido} onChange={(e) => setCheckoutPdv({ ...checkoutPdv, recebido: e.target.value })} /></label> : <button className="secundario" style={{ height: 46, minHeight: 46 }} onClick={() => {
                      const valor = checkoutPdv.valorForma ? paraCentavos(checkoutPdv.valorForma) : Math.max(0, restanteCheckout);
                      if (!valor || valor <= 0 || valor > restanteCheckout) { setErro("Informe um valor válido, sem passar do restante"); return; }
                      setErro("");
                      setCheckoutPdv({ ...checkoutPdv, valorForma: "", recebido: "", parciais: [...parciaisCheckout, { forma: checkoutPdv.forma, valor_centavos: valor, recebido_centavos: null }] });
                    }}>Adicionar parte</button>}
                  </div>
                  {checkoutPdv.forma === "dinheiro" && <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
                    <p style={{ margin: 0, fontSize: 16, fontWeight: 800, color: trocoCheckout !== null && trocoCheckout >= 0 ? "#6ee7b7" : "#fca5a5" }}>{trocoCheckout === null ? "Informe o valor recebido" : trocoCheckout >= 0 ? `Troco: ${reais(trocoCheckout)}` : `Faltam ${reais(-trocoCheckout)}`}</p>
                    <button className="secundario" style={{ height: 46, minHeight: 46, padding: "8px 14px" }} onClick={() => {
                      const valor = checkoutPdv.valorForma ? paraCentavos(checkoutPdv.valorForma) : Math.max(0, restanteCheckout);
                      const recebido = checkoutPdv.recebido ? paraCentavos(checkoutPdv.recebido) : null;
                      if (!valor || valor <= 0 || valor > restanteCheckout) { setErro("Informe um valor válido, sem passar do restante"); return; }
                      if (recebido === null || recebido < valor) { setErro("Valor recebido menor que a parte em dinheiro"); return; }
                      setErro("");
                      setCheckoutPdv({ ...checkoutPdv, valorForma: "", recebido: "", parciais: [...parciaisCheckout, { forma: "dinheiro", valor_centavos: valor, recebido_centavos: recebido }] });
                    }}>Adicionar parte</button>
                  </div>}
                  </>}
                  <div className="checkout-dupla" style={{ alignItems: "end" }}>
                    <label className="checkout-campo">Dividir entre quantas pessoas?<input inputMode="numeric" value={checkoutPdv.pessoas} onChange={(e) => setCheckoutPdv({ ...checkoutPdv, pessoas: e.target.value.replace(/\D/g, "") })} /></label>
                    <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "#cbd5e1" }}>{pessoasCheckout > 1 && totalCheckout > 0 ? `${reais(porPessoaCheckout)} por pessoa${ultimaPessoaCheckout !== porPessoaCheckout ? `, última ${reais(ultimaPessoaCheckout)}` : ""}` : rotuloTipo(mesaAtual).conferir}</p>
                  </div>
                  <div className="checkout-resumo">
                    <div style={{ display: "flex", justifyContent: "space-between" }}><span>Subtotal</span><strong>{reais(subtotalCheckout)}</strong></div>
                    <div style={{ display: "flex", justifyContent: "space-between", color: "#6ee7b7" }}><span>Desconto</span><strong>− {reais(descontoCheckout)}</strong></div>
                    <div style={{ display: "flex", justifyContent: "space-between", color: "#fcd34d" }}><span>Acréscimo</span><strong>+ {reais(acrescimoCheckout)}</strong></div>
                    {taxaEntregaCheckout > 0 && <div style={{ display: "flex", justifyContent: "space-between", color: "#93c5fd" }}><span>Taxa de entrega</span><strong>+ {reais(taxaEntregaCheckout)}</strong></div>}
                    {couvertCheckout > 0 && <div style={{ display: "flex", justifyContent: "space-between", color: "#f9a8d4" }}><span>Couvert artístico · {mesaAtual.couvert_pessoas} pessoa(s)</span><strong>+ {reais(couvertCheckout)}</strong></div>}
                    {totalCheckout < 0 && <p style={{ color: "#fca5a5", fontWeight: 800, margin: 0 }}>Desconto maior que o subtotal mais acréscimo.</p>}
                  </div>
                </div>
              </div>
              <div className="checkout-rodape">
                <div style={{ fontSize: 24, fontWeight: 800 }}>Total <strong style={{ color: "#a78bfa" }}>{reais(Math.max(0, totalCheckout))}</strong></div>
                <button className="sucesso" disabled={totalCheckout < 0 || restanteCheckout < 0 || (pedidosDaMesa.some((p: any) => p.estado !== "entregue") && (mesaAtual.tipo === "mesa" || !checkoutPdv.confirmouPendente)) || (restanteCheckout > 0 && checkoutPdv.forma === "dinheiro" && (trocoCheckout === null || trocoCheckout < 0))} style={{ flex: 1, fontSize: 18, padding: "13px 24px" }} onClick={finalizarCheckoutPdv}>{conferenciaCompleta ? "Confirmar conferência · Enter" : "Finalizar checkout · Enter"}</button>
                <button className="secundario" style={{ fontSize: 16, padding: "13px 20px" }} onClick={fecharCheckoutPdv}>Voltar · Esc</button>
              </div>
            </section>
          </div>}
          {modalCartaoAberto && checkoutPdv && <div className="modal-fundo" style={{ zIndex: 85, placeItems: "center", padding: 12 }} role="dialog" aria-modal="true" aria-label="Crédito ou débito" onClick={() => setModalCartaoAberto(false)}>
            <section className="cartao" data-modal-cartao="true" style={{ width: "min(92vw, 420px)", textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
              <h2 style={{ marginTop: 0 }}>Cartão: crédito ou débito?</h2>
              <div style={{ display: "grid", gap: 10 }}>
                <button style={{ fontSize: 19, padding: 16 }} onClick={() => { setCheckoutPdv({ ...checkoutPdv, forma: "cartao_credito" }); setModalCartaoAberto(false); window.setTimeout(() => document.getElementById("checkout-valor-forma")?.focus(), 0); }}>1 · Crédito</button>
                <button style={{ fontSize: 19, padding: 16 }} onClick={() => { setCheckoutPdv({ ...checkoutPdv, forma: "cartao_debito" }); setModalCartaoAberto(false); window.setTimeout(() => document.getElementById("checkout-valor-forma")?.focus(), 0); }}>2 · Débito</button>
                <button className="secundario" onClick={() => setModalCartaoAberto(false)}>Voltar · Esc</button>
              </div>
            </section>
          </div>}
          {recibo && <div className="modal-fundo" style={{ zIndex: 90, placeItems: "center", padding: 12 }} role="dialog" aria-modal="true" aria-label="Checkout finalizado" onClick={() => setRecibo(null)}>
            <section className="cartao" style={{ width: "min(92vw, 460px)", textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
              <h2 style={{ marginTop: 0 }}>Checkout finalizado</h2>
              <p style={{ color: "#9ca3af" }}>{recibo.mesa} · total <strong style={{ color: "#a78bfa" }}>{reais(recibo.total_centavos)}</strong>{recibo.troco_centavos ? ` · troco ${reais(recibo.troco_centavos)}` : ""}</p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                <button onClick={() => imprimir(recibo)}>Imprimir recibo</button>
                <button className="secundario" onClick={() => setRecibo(null)}>Fechar · Enter</button>
              </div>
            </section>
          </div>}
          {comandaQr && <div className="modal-fundo" style={{ zIndex: 999, placeItems: "center" }} role="dialog" aria-modal="true" aria-label={`QR da comanda ${referenciaComanda(comandaQr.numero)}`} onClick={() => setComandaQr(null)}>
            <section className="cartao" style={{ width: "min(92vw, 520px)", textAlign: "center", maxHeight: "92dvh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
              <h2 style={{ margin: "0 0 8px", fontSize: 28 }}>Comanda {referenciaComanda(comandaQr.numero)}</h2>
              <p style={{ color: "#9ca3af", lineHeight: 1.6, marginTop: 0 }}>Mostre para o cliente escanear e acompanhar a comanda no celular. O link expira 10 minutos depois do checkout.</p>
              <img src={comandaQr.qr} alt={`QR code da comanda ${referenciaComanda(comandaQr.numero)}`} style={{ width: "min(78vw, 380px)", height: "auto", background: "#fff", borderRadius: 18, padding: 12 }} />
              <p style={{ color: "#6b7280", fontSize: 13, wordBreak: "break-all" }}>{comandaQr.url}</p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 14 }}>
                <button className="secundario" onClick={() => mostrarComanda(comandaQr.numero, true)}>Gerar novo QR</button>
                <button onClick={() => setComandaQr(null)}>Fechar</button>
              </div>
              <p style={{ color: "#6b7280", fontSize: 13, lineHeight: 1.6 }}>Gerar novo QR invalida o link anterior. Sem internet para o cliente abrir o link, use o bloco de comanda do estabelecimento e lance o pedido no sistema normalmente.</p>
            </section>
          </div>}
        </div>
      </div>
    </main>
  {modalRestauracaoPrimeiro}
  {modalPrimeiroUso}
  {pinModal && <div className="modal-fundo" style={{ zIndex: 1000, placeItems: "center", padding: 12 }} role="dialog" aria-modal="true" aria-label={pinModal.titulo} onClick={cancelarPinModal}>
    <section className="cartao" style={{ width: "min(94vw, 420px)", textAlign: "center", padding: 22 }} onClick={(e) => e.stopPropagation()}>
      <h2 style={{ margin: "0 0 6px", fontSize: 26 }}>{pinModal.titulo}</h2>
      <p style={{ color: "#9ca3af", lineHeight: 1.6, marginTop: 0 }}>{pinModal.descricao}</p>
      {!modoDemo && <>
        <input autoFocus autoComplete="off" name="codariafood-garcom-acesso" data-lpignore="true" data-1p-ignore="true" aria-label="Seu usuário de garçom" placeholder="Seu usuário de garçom" value={pinModal.login} onChange={(e) => setPinModal({ ...pinModal, login: e.target.value, erro: "" })} style={{ fontSize: 20, padding: "12px 10px", width: "100%", boxSizing: "border-box" }} />
        <input type="password" autoComplete="off" name="codariafood-garcom-senha" data-lpignore="true" data-1p-ignore="true" aria-label="Sua senha" placeholder="Sua senha" value={pinModal.senha} onChange={(e) => setPinModal({ ...pinModal, senha: e.target.value, erro: "" })} onKeyDown={(e) => { if (e.key === "Enter") confirmarPinModal(); if (e.key === "Escape") cancelarPinModal(); }} style={{ fontSize: 20, padding: "12px 10px", width: "100%", boxSizing: "border-box", marginTop: 10 }} />
      </>}
      {modoDemo && <input autoFocus inputMode="numeric" type="password" autoComplete="one-time-code" name="codariafood-pin-confirmacao" data-lpignore="true" data-1p-ignore="true" aria-label="Seu PIN" value={pinModal.pin} onChange={(e) => setPinModal({ ...pinModal, pin: e.target.value.replace(/\D/g, "").slice(0, 8), erro: "" })} onKeyDown={(e) => { if (e.key === "Enter") confirmarPinModal(); if (e.key === "Escape") cancelarPinModal(); }} style={{ fontSize: 34, textAlign: "center", letterSpacing: 12, padding: "12px 10px" }} placeholder="••••" />}
      {modoDemo && <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10, marginTop: 14 }}>
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "apagar", "0", "limpar"].map((tecla) => <button key={tecla} className="secundario" style={{ minHeight: 64, fontSize: tecla.length > 1 ? 16 : 28, fontWeight: 800 }} onClick={() => setPinModal({ ...pinModal, erro: "", pin: tecla === "apagar" ? pinModal.pin.slice(0, -1) : tecla === "limpar" ? "" : (pinModal.pin + tecla).slice(0, 8) })}>{tecla === "apagar" ? "⌫ Apagar" : tecla === "limpar" ? "Limpar" : tecla}</button>)}
      </div>}
      {pinModal.erro && <p style={{ color: "#fca5a5", fontWeight: 800, margin: "14px 0 0" }}>{pinModal.erro}</p>}
      <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
        <button className="sucesso" disabled={pinModal.enviando || (modoDemo ? pinModal.pin.length < 4 : !pinModal.login.trim() || !pinModal.senha)} style={{ flex: 1, fontSize: 19, padding: 15 }} onClick={confirmarPinModal}>{pinModal.enviando ? "Confirmando..." : modoDemo ? "Confirmar com meu PIN" : "Confirmar com minha senha"}</button>
        <button className="secundario" style={{ fontSize: 17, padding: "15px 20px" }} onClick={cancelarPinModal}>Cancelar</button>
      </div>
      <p style={{ color: "#6b7280", fontSize: 13, margin: "12px 0 0" }}>Cancelar não perde o pedido montado.</p>
    </section>
  </div>}
  {impressao && <div className="area-impressao" aria-hidden="true">
    <h1>{impressao.estabelecimento}</h1>
    <p><strong>{impressao.titulo}</strong></p>
    <p>{impressao.mesa}{impressao.pedido_id ? ` · Pedido ${impressao.pedido_id}` : ""}</p>
    <p>{new Date(impressao.quando).toLocaleString("pt-BR")}{impressao.quem ? ` · ${impressao.quem}` : ""}</p>
    <hr />
    {impressao.itens.map((i: any, indice: number) => <div key={indice} className="impressao-linha"><span>{i.quantidade}× {i.nome}{i.detalhe ? <><br /><small>{i.detalhe}</small></> : null}</span><span>{reais(i.preco_centavos * i.quantidade)}</span></div>)}
    <hr />
    {impressao.subtotal_centavos !== undefined && <div className="impressao-linha"><span>Subtotal</span><span>{reais(impressao.subtotal_centavos)}</span></div>}
    {impressao.desconto_centavos > 0 && <div className="impressao-linha"><span>Desconto</span><span>− {reais(impressao.desconto_centavos)}</span></div>}
    {impressao.acrescimo_centavos > 0 && <div className="impressao-linha"><span>Acréscimo</span><span>+ {reais(impressao.acrescimo_centavos)}</span></div>}
    {impressao.taxa_entrega_centavos > 0 && <div className="impressao-linha"><span>Taxa de entrega</span><span>+ {reais(impressao.taxa_entrega_centavos)}</span></div>}
    {impressao.couvert_centavos > 0 && <div className="impressao-linha"><span>Couvert artístico{impressao.couvert_pessoas ? ` · ${impressao.couvert_pessoas} pessoa(s)` : ""}</span><span>+ {reais(impressao.couvert_centavos)}</span></div>}
    <div className="impressao-linha impressao-total"><span>Total</span><span>{reais(impressao.total_centavos)}</span></div>
    {impressao.formas?.map((f: any, indice: number) => <div key={indice} className="impressao-linha"><span>{{ dinheiro: "Dinheiro", cartao: "Cartão", cartao_credito: "Cartão de crédito", cartao_debito: "Cartão de débito", pix: "Pix" }[f.forma as string] || f.forma}</span><span>{reais(f.valor_centavos)}</span></div>)}
    {impressao.troco_centavos > 0 && <div className="impressao-linha"><span>Troco</span><span>{reais(impressao.troco_centavos)}</span></div>}
    <hr />
    <p>Obrigado pela preferência</p>
  </div>}
  </>);
}