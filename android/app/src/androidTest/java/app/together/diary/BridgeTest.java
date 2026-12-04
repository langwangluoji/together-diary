package app.together.diary;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class BridgeTest {
    @Test public void bundledWebViewCanQueryRecorder() throws Exception {
        try (ActivityScenario<MainActivity> activity = ActivityScenario.launch(MainActivity.class)) {
            long deadline = android.os.SystemClock.elapsedRealtime() + 20000;
            while (android.os.SystemClock.elapsedRealtime() < deadline) {
                AtomicReference<String> state = new AtomicReference<>();
                CountDownLatch received = new CountDownLatch(1);
                String script = "(function(){"
                    + "if(location.origin !== 'https://localhost' || !document.getElementById('root')"
                    + " || !window.Capacitor || !window.Capacitor.nativePromise) return 'loading';"
                    + "if(!window.bridgeTestState){window.bridgeTestState='waiting';"
                    + "window.Capacitor.nativePromise('TogetherLocation','status',{}).then(s=>"
                    + "window.bridgeTestState=(s.recording===false && s.ownerId===null && s.count===0)?'ok':'invalid',"
                    + "()=>window.bridgeTestState='error');}return window.bridgeTestState;})()";
                activity.onActivity(main -> main.getBridge().getWebView().evaluateJavascript(script, result -> {
                    state.set(result);
                    received.countDown();
                }));
                assertTrue(received.await(3, TimeUnit.SECONDS));
                if ("\"ok\"".equals(state.get())) return;
                if ("\"error\"".equals(state.get()) || "\"invalid\"".equals(state.get()))
                    fail("Unexpected status result: " + state.get());
                Thread.sleep(100);
            }
            fail("Local web application did not receive the native recorder status");
        }
    }
}

