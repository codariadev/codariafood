package dev.codaria.food.garcom;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

@CapacitorPlugin(name = "AtualizadorApk")
public class AtualizadorApkPlugin extends Plugin {

    @PluginMethod
    public void infoInstalado(PluginCall call) {
        try {
            Context contexto = getContext();
            PackageInfo info = contexto.getPackageManager().getPackageInfo(contexto.getPackageName(), 0);
            JSObject resposta = new JSObject();
            resposta.put("versao", info.versionName == null ? "" : info.versionName);
            resposta.put("versionCode", Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode() : info.versionCode);
            call.resolve(resposta);
        } catch (PackageManager.NameNotFoundException e) {
            call.reject("Nao consegui ler a versao instalada do app.", e);
        }
    }

    private boolean podeInstalar(Context contexto) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O
            || contexto.getPackageManager().canRequestPackageInstalls();
    }

    private void abrirPermissaoInstalacao(Context contexto) {
        Intent intent = new Intent(
            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.parse("package:" + contexto.getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        contexto.startActivity(intent);
    }

    private static String hex(byte[] bytes) {
        StringBuilder texto = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) texto.append(String.format("%02x", b));
        return texto.toString();
    }

    @PluginMethod
    public void baixarEInstalar(PluginCall call) {
        String urlTexto = call.getString("url", "");
        String shaEsperado = call.getString("sha256", "").trim().toLowerCase();
        if (!urlTexto.startsWith("http://") && !urlTexto.startsWith("https://")) {
            call.reject("Endereco de download do app invalido.");
            return;
        }
        if (shaEsperado.length() != 64) {
            call.reject("O caixa nao informou a conferencia do arquivo do app. Atualize o caixa e tente de novo.");
            return;
        }
        new Thread(() -> {
            HttpURLConnection conexao = null;
            try {
                Context contexto = getContext().getApplicationContext();
                File pasta = new File(contexto.getCacheDir(), "atualizacoes");
                if (!pasta.exists() && !pasta.mkdirs()) {
                    call.reject("Nao consegui preparar o espaco para baixar o app.");
                    return;
                }
                File destino = new File(pasta, "codariafood-garcom.apk");
                File parcial = new File(pasta, "codariafood-garcom.apk.parcial");
                if (parcial.exists()) parcial.delete();

                conexao = (HttpURLConnection) new URL(urlTexto).openConnection();
                conexao.setConnectTimeout(10000);
                conexao.setReadTimeout(60000);
                conexao.setRequestProperty("Cache-Control", "no-store");
                int status = conexao.getResponseCode();
                if (status < 200 || status >= 300) {
                    call.reject("O caixa respondeu erro " + status + " ao baixar o app.");
                    return;
                }
                MessageDigest resumo = MessageDigest.getInstance("SHA-256");
                long total = 0;
                try (InputStream entrada = conexao.getInputStream();
                     FileOutputStream saida = new FileOutputStream(parcial)) {
                    byte[] buffer = new byte[65536];
                    int lidos;
                    while ((lidos = entrada.read(buffer)) != -1) {
                        saida.write(buffer, 0, lidos);
                        resumo.update(buffer, 0, lidos);
                        total += lidos;
                    }
                }
                if (total == 0 || !shaEsperado.equals(hex(resumo.digest()))) {
                    parcial.delete();
                    call.reject("O arquivo baixado nao conferiu. Nada foi instalado; tente de novo na rede do restaurante.");
                    return;
                }
                if (destino.exists()) destino.delete();
                if (!parcial.renameTo(destino)) {
                    call.reject("Nao consegui guardar o app baixado para instalar.");
                    return;
                }

                if (!podeInstalar(contexto)) {
                    abrirPermissaoInstalacao(contexto);
                    JSObject resposta = new JSObject();
                    resposta.put("baixado", true);
                    resposta.put("precisaPermissao", true);
                    resposta.put("bytes", total);
                    call.resolve(resposta);
                    return;
                }

                Uri uri = FileProvider.getUriForFile(
                    contexto, contexto.getPackageName() + ".fileprovider", destino);
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                contexto.startActivity(intent);

                JSObject resposta = new JSObject();
                resposta.put("baixado", true);
                resposta.put("precisaPermissao", false);
                resposta.put("bytes", total);
                call.resolve(resposta);
            } catch (Exception e) {
                call.reject("Nao consegui baixar ou abrir a instalacao do app: " + e.getMessage(), e);
            } finally {
                if (conexao != null) conexao.disconnect();
            }
        }).start();
    }
}
