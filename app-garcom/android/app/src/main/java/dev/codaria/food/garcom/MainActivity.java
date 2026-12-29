package dev.codaria.food.garcom;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DescobertaCaixaPlugin.class);
        registerPlugin(AtualizadorApkPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
