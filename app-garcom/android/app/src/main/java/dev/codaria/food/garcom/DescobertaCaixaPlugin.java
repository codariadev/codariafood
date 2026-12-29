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

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@CapacitorPlugin(name = "DescobertaCaixa")
public class DescobertaCaixaPlugin extends Plugin {
    private static final int PORTA_DESCOBERTA = 3101;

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

    @PluginMethod
    public void procurar(PluginCall call) {
        int tempoMs = call.getInt("tempoMs", 4500);
        new Thread(() -> {
            Map<String, JSObject> encontrados = new LinkedHashMap<>();
            WifiManager.MulticastLock trava = null;
            DatagramSocket socket = null;
            int broadcastsEnviados = 0;
            int pacotesRecebidos = 0;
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

                socket = new DatagramSocket(null);
                socket.setReuseAddress(true);
                socket.setBroadcast(true);
                try {
                    socket.bind(new InetSocketAddress(PORTA_DESCOBERTA));
                } catch (Exception e) {
                    socket.bind(new InetSocketAddress(0));
                    if (erroDiagnostico.isEmpty()) erroDiagnostico = "bind3101: " + e.getMessage();
                }

                byte[] pedido = "{\"marca\":\"codariafood-procura-v1\"}".getBytes(StandardCharsets.UTF_8);
                List<InetAddress> destinos = destinosBroadcast(wifi);
                long limite = System.currentTimeMillis() + Math.max(1000, tempoMs);
                long proximoEnvio = 0;
                byte[] buffer = new byte[4096];
                while (System.currentTimeMillis() < limite) {
                    if (System.currentTimeMillis() >= proximoEnvio) {
                        for (InetAddress destino : destinos) {
                            try {
                                socket.send(new DatagramPacket(pedido, pedido.length, destino, PORTA_DESCOBERTA));
                                broadcastsEnviados++;
                            } catch (Exception e) {
                                if (erroDiagnostico.isEmpty()) erroDiagnostico = String.valueOf(e.getMessage());
                            }
                        }
                        proximoEnvio = System.currentTimeMillis() + 900;
                    }
                    int restante = (int) Math.max(1, limite - System.currentTimeMillis());
                    socket.setSoTimeout(Math.min(300, restante));
                    DatagramPacket pacote = new DatagramPacket(buffer, buffer.length);
                    try {
                        socket.receive(pacote);
                    } catch (SocketTimeoutException e) {
                        continue;
                    }
                    pacotesRecebidos++;
                    try {
                        String texto = new String(pacote.getData(), pacote.getOffset(), pacote.getLength(), StandardCharsets.UTF_8);
                        JSONObject dados = new JSONObject(texto);
                        if (!"codariafood-caixa-v1".equals(dados.optString("marca"))) continue;
                        String ip = pacote.getAddress().getHostAddress();
                        int porta = dados.optInt("porta", 3100);
                        String id = dados.optString("id", ip + ":" + porta);
                        JSObject caixa = new JSObject();
                        caixa.put("id", id);
                        caixa.put("nome", dados.optString("nome", "CodariaFood"));
                        caixa.put("endereco", "http://" + ip + ":" + porta);
                        caixa.put("versao", dados.optString("versao", ""));
                        encontrados.put(id, caixa);
                    } catch (Exception ignored) {
                    }
                }

                JSArray lista = new JSArray();
                for (JSObject caixa : encontrados.values()) lista.put(caixa);
                JSObject diagnostico = new JSObject();
                diagnostico.put("broadcastsEnviados", broadcastsEnviados);
                diagnostico.put("pacotesRecebidos", pacotesRecebidos);
                diagnostico.put("erro", erroDiagnostico);
                JSObject resposta = new JSObject();
                resposta.put("caixas", lista);
                resposta.put("diagnostico", diagnostico);
                call.resolve(resposta);
            } catch (Exception e) {
                call.reject("Nao consegui procurar o caixa na rede local: " + e.getMessage(), e);
            } finally {
                if (socket != null) socket.close();
                if (trava != null && trava.isHeld()) trava.release();
            }
        }).start();
    }
}
