package app.together.diary;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state) {
        registerPlugin(TogetherLocation.class);
        registerPlugin(TogetherNotifications.class);
        super.onCreate(state);
        if (getBridge() != null) {
            // Keep the origin-scoped WebMessageListener. Disable Capacitor's legacy
            // all-frame JavaScript interface if an old WebView fell back to it.
            getBridge().getWebView().removeJavascriptInterface("androidBridge");
        }
    }
}


