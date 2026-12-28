package dev.codaria.food.garcom;

import android.content.Context;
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
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

@CapacitorPlugin(name = "DescobertaCaixa")
public class DescobertaCaixaPlugin extends Plugin {
    private static final int PORTA_DESCOBERTA = 3101;

    @PluginMethod
    public void procurar(PluginCall call) {
        int tempoMs = call.getInt("tempoMs", 4500);
        new Thread(() -> {
            Map<String, JSObject> encontrados = new LinkedHashMap<>();
            WifiManager.MulticastLock trava = null;
            DatagramSocket socket = null;
            try {
                Context contexto = getContext().getApplicationContext();
                WifiManager wifi = (WifiManager) contexto.getSystemService(Context.WIFI_SERVICE);
                if (wifi != null) {
                    trava = wifi.createMulticastLock("codariafood-descoberta");
                    trava.setReferenceCounted(false);
                    trava.acquire();
                }

                socket = new DatagramSocket(PORTA_DESCOBERTA);
                socket.setBroadcast(true);
                socket.setReuseAddress(true);

                byte[] pedido = "{\"marca\":\"codariafood-procura-v1\"}".getBytes(StandardCharsets.UTF_8);
                DatagramPacket pacotePedido = new DatagramPacket(
                    pedido,
                    pedido.length,
                    InetAddress.getByName("255.255.255.255"),
                    PORTA_DESCOBERTA
                );
                try { socket.send(pacotePedido); } catch (Exception ignored) { }

                long limite = System.currentTimeMillis() + Math.max(1000, tempoMs);
                byte[] buffer = new byte[4096];
                while (System.currentTimeMillis() < limite) {
                    int restante = (int) Math.max(1, limite - System.currentTimeMillis());
                    socket.setSoTimeout(Math.min(500, restante));
                    DatagramPacket pacote = new DatagramPacket(buffer, buffer.length);
                    try {
                        socket.receive(pacote);
                    } catch (SocketTimeoutException e) {
                        continue;
                    }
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
                        // Ignora pacotes de outros programas.
                    }
                }

                JSArray lista = new JSArray();
                for (JSObject caixa : encontrados.values()) lista.put(caixa);
                JSObject resposta = new JSObject();
                resposta.put("caixas", lista);
                call.resolve(resposta);
            } catch (Exception e) {
                call.reject("Nao consegui procurar o caixa na rede local", e);
            } finally {
                if (socket != null) socket.close();
                if (trava != null && trava.isHeld()) trava.release();
            }
        }).start();
    }
}
