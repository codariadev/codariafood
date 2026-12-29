package dev.codaria.food.garcom;

import android.content.Context;
import android.net.DhcpInfo;
import android.net.wifi.WifiManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

@CapacitorPlugin(name = "DescobertaCaixa")
public class DescobertaCaixaPlugin extends Plugin {
    private static final int PORTA_DESCOBERTA = 3101;
    private static final int PORTA_CAIXA = 3100;

    private List<InetAddress> destinosBroadcast(WifiManager wifi) {
        List<InetAddress> destinos = new ArrayList<>();
        try {
            destinos.add(InetAddress.getByName("255.255.255.255"));
        } catch (Exception ignored) {
        }
        try {
            if (wifi != null) {
                DhcpInfo dhcp = wifi.getDhcpInfo();
                if (dhcp != null && dhcp.ipAddress != 0 && dhcp.netmask != 0) {
                    int broadcast = (dhcp.ipAddress & dhcp.netmask) | ~dhcp.netmask;
                    byte[] bytes = new byte[] {
                        (byte) (broadcast & 0xff),
                        (byte) ((broadcast >> 8) & 0xff),
                        (byte) ((broadcast >> 16) & 0xff),
                        (byte) ((broadcast >> 24) & 0xff)
                    };
                    InetAddress subRede = InetAddress.getByAddress(bytes);
                    if (!destinos.contains(subRede)) destinos.add(subRede);
                }
            }
        } catch (Exception ignored) {
        }
        return destinos;
    }

    private void registrarPacote(DatagramPacket pacote, Map<String, JSObject> encontrados) {
        try {
            String texto = new String(pacote.getData(), pacote.getOffset(), pacote.getLength(), StandardCharsets.UTF_8);
            JSONObject dados = new JSONObject(texto);
            if (!"codariafood-caixa-v1".equals(dados.optString("marca"))) return;
            String ip = pacote.getAddress().getHostAddress();
            int porta = dados.optInt("porta", PORTA_CAIXA);
            String id = dados.optString("id", ip + ":" + porta);
            JSObject caixa = new JSObject();
            caixa.put("id", id);
            caixa.put("nome", dados.optString("nome", "CodariaFood"));
            caixa.put("endereco", "http://" + ip + ":" + porta);
            caixa.put("versao", dados.optString("versao", ""));
            synchronized (encontrados) {
                encontrados.put(id, caixa);
            }
        } catch (Exception ignored) {
        }
    }

    private boolean ehCodariaFood(String ip) {
        HttpURLConnection conexao = null;
        try {
            URL url = new URL("http://" + ip + ":" + PORTA_CAIXA + "/api/login");
            conexao = (HttpURLConnection) url.openConnection();
            conexao.setConnectTimeout(600);
            conexao.setReadTimeout(600);
            conexao.setRequestMethod("GET");
            if (conexao.getResponseCode() != 200) return false;
            BufferedReader leitor = new BufferedReader(new InputStreamReader(conexao.getInputStream(), StandardCharsets.UTF_8));
            StringBuilder corpo = new StringBuilder();
            String linha;
            while ((linha = leitor.readLine()) != null && corpo.length() < 4096) corpo.append(linha);
            leitor.close();
            JSONObject dados = new JSONObject(corpo.toString());
            return "codariafood".equals(dados.optString("sistema"));
        } catch (Exception e) {
            return false;
        } finally {
            if (conexao != null) conexao.disconnect();
        }
    }

    private int varrerSubRede(WifiManager wifi, Map<String, JSObject> encontrados, long limiteMs) {
        AtomicInteger testados = new AtomicInteger(0);
        try {
            if (wifi == null) return 0;
            DhcpInfo dhcp = wifi.getDhcpInfo();
            if (dhcp == null || dhcp.ipAddress == 0 || dhcp.netmask == 0) return 0;
            int ip = dhcp.ipAddress;
            int mascara = dhcp.netmask;
            int rede = ip & mascara;
            int totalHosts = ~mascara;
            if (totalHosts <= 0 || totalHosts > 1022) return 0;
            List<String> candidatos = new ArrayList<>();
            for (int i = 1; i < totalHosts; i++) {
                int host = rede | i;
                if (host == ip) continue;
                candidatos.add((host & 0xff) + "." + ((host >> 8) & 0xff) + "." + ((host >> 16) & 0xff) + "." + ((host >> 24) & 0xff));
            }
            ExecutorService executor = Executors.newFixedThreadPool(64);
            for (String candidato : candidatos) {
                executor.submit(() -> {
                    testados.incrementAndGet();
                    try (Socket socket = new Socket()) {
                        socket.connect(new InetSocketAddress(candidato, PORTA_CAIXA), 350);
                    } catch (Exception e) {
                        return;
                    }
                    if (!ehCodariaFood(candidato)) return;
                    JSObject caixa = new JSObject();
                    caixa.put("id", candidato + ":" + PORTA_CAIXA);
                    caixa.put("nome", "CodariaFood");
                    caixa.put("endereco", "http://" + candidato + ":" + PORTA_CAIXA);
                    caixa.put("versao", "");
                    synchronized (encontrados) {
                        encontrados.put(candidato + ":" + PORTA_CAIXA, caixa);
                    }
                });
            }
            executor.shutdown();
            long restante = Math.max(500, limiteMs - System.currentTimeMillis());
            executor.awaitTermination(restante, TimeUnit.MILLISECONDS);
            executor.shutdownNow();
        } catch (Exception ignored) {
        }
        return testados.get();
    }

    @PluginMethod
    public void procurar(PluginCall call) {
        int tempoMs = call.getInt("tempoMs", 9000);
        new Thread(() -> {
            Map<String, JSObject> encontrados = Collections.synchronizedMap(new LinkedHashMap<>());
            WifiManager.MulticastLock trava = null;
            DatagramSocket socket = null;
            DatagramSocket ouvinte = null;
            int broadcastsEnviados = 0;
            int pacotesRecebidos = 0;
            int hostsTestados = 0;
            String erroDiagnostico = "";
            try {
                Context contexto = getContext().getApplicationContext();
                WifiManager wifi = (WifiManager) contexto.getSystemService(Context.WIFI_SERVICE);
                if (wifi != null) {
                    try {
                        trava = wifi.createMulticastLock("codariafood-descoberta");
                        trava.setReferenceCounted(false);
                        trava.acquire();
                    } catch (Exception e) {
                        trava = null;
                        if (erroDiagnostico.isEmpty()) erroDiagnostico = "multicast: " + e.getMessage();
                    }
                }

                long limite = System.currentTimeMillis() + Math.max(3000, tempoMs);
                long limiteBroadcast = System.currentTimeMillis() + Math.min(3500, Math.max(2000, tempoMs / 2));

                socket = new DatagramSocket(null);
                socket.setReuseAddress(true);
                socket.setBroadcast(true);
                socket.bind(new InetSocketAddress(0));

                try {
                    ouvinte = new DatagramSocket(null);
                    ouvinte.setReuseAddress(true);
                    ouvinte.setBroadcast(true);
                    ouvinte.bind(new InetSocketAddress(PORTA_DESCOBERTA));
                } catch (Exception e) {
                    ouvinte = null;
                    if (erroDiagnostico.isEmpty()) erroDiagnostico = "bind3101: " + e.getMessage();
                }

                byte[] pedido = "{\"marca\":\"codariafood-procura-v1\"}".getBytes(StandardCharsets.UTF_8);
                List<InetAddress> destinos = destinosBroadcast(wifi);
                long proximoEnvio = 0;
                byte[] buffer = new byte[4096];
                byte[] bufferOuvinte = new byte[4096];
                while (System.currentTimeMillis() < limiteBroadcast && encontrados.isEmpty()) {
                    if (System.currentTimeMillis() >= proximoEnvio) {
                        for (InetAddress destino : destinos) {
                            try {
                                socket.send(new DatagramPacket(pedido, pedido.length, destino, PORTA_DESCOBERTA));
                                broadcastsEnviados++;
                            } catch (Exception e) {
                                if (erroDiagnostico.isEmpty()) erroDiagnostico = String.valueOf(e.getMessage());
                            }
                        }
                        proximoEnvio = System.currentTimeMillis() + 700;
                    }
                    socket.setSoTimeout(120);
                    DatagramPacket pacote = new DatagramPacket(buffer, buffer.length);
                    try {
                        socket.receive(pacote);
                        pacotesRecebidos++;
                        registrarPacote(pacote, encontrados);
                    } catch (SocketTimeoutException ignored) {
                    }
                    if (ouvinte != null) {
                        ouvinte.setSoTimeout(120);
                        DatagramPacket anuncio = new DatagramPacket(bufferOuvinte, bufferOuvinte.length);
                        try {
                            ouvinte.receive(anuncio);
                            pacotesRecebidos++;
                            registrarPacote(anuncio, encontrados);
                        } catch (SocketTimeoutException ignored) {
                        }
                    }
                }

                if (encontrados.isEmpty()) {
                    hostsTestados = varrerSubRede(wifi, encontrados, limite);
                }

                JSArray lista = new JSArray();
                synchronized (encontrados) {
                    for (JSObject caixa : encontrados.values()) lista.put(caixa);
                }
                JSObject diagnostico = new JSObject();
                diagnostico.put("broadcastsEnviados", broadcastsEnviados);
                diagnostico.put("pacotesRecebidos", pacotesRecebidos);
                diagnostico.put("hostsTestados", hostsTestados);
                diagnostico.put("erro", erroDiagnostico);
                JSObject resposta = new JSObject();
                resposta.put("caixas", lista);
                resposta.put("diagnostico", diagnostico);
                call.resolve(resposta);
            } catch (Exception e) {
                call.reject("Nao consegui procurar o caixa na rede local: " + e.getMessage(), e);
            } finally {
                if (socket != null) socket.close();
                if (ouvinte != null) ouvinte.close();
                if (trava != null && trava.isHeld()) trava.release();
            }
        }).start();
    }
}
