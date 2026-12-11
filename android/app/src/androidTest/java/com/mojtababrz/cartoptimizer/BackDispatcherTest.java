package com.mojtababrz.cartoptimizer;

import android.view.KeyEvent;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class BackDispatcherTest {
    private String evaluate(ActivityScenario<MainActivity> scenario, String script) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        scenario.onActivity(activity -> {
            WebView web = RetailerFixtures.browser(activity);
            assertNotNull("Planner WebView is missing",web);
            web.evaluateJavascript(script, value -> { result.set(value); done.countDown(); });
        });
        assertTrue("JavaScript callback timed out: " + script, done.await(10, TimeUnit.SECONDS));
        return result.get();
    }

    private void awaitTrue(ActivityScenario<MainActivity> scenario, String condition) throws Exception {
        long deadline=android.os.SystemClock.elapsedRealtime()+30000;
        while(android.os.SystemClock.elapsedRealtime()<deadline) {
            if ("true".equals(evaluate(scenario, condition))) return;
            Thread.sleep(100);
        }
        fail("Condition not reached: " + condition);
    }

    @Test public void systemBackClosesDialogThenReturnsToListAfterRecreation() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(RetailerFixtures.plannerIntent())) {
            // Do not tear down the initial renderer while its packaged assets and
            // startup preference echoes are still in flight.
            awaitTrue(scenario, "document.documentElement.dataset.uiReady==='true'");
            scenario.recreate();
            awaitTrue(scenario, "document.documentElement.dataset.uiReady==='true'");
            // The web UI echoes preferences during startup/recreation. Repeating
            // the same effective appearance must leave native back responsive.
            evaluate(scenario, "for(let i=0;i<2;i++){CartwiseAndroid.setAppearance(document.documentElement.dataset.theme);CartwiseAndroid.setFont(CartwiseAndroid.savedFont());CartwiseAndroid.setLanguage(CartwiseAndroid.savedLanguage());}true");
            evaluate(scenario, "document.querySelector('.nav[data-tab=settings]').click(); true");
            awaitTrue(scenario, "document.querySelector('.nav.active')?.dataset.tab==='settings'");
            // Use the same focusable close control as the app's choice sheets.
            // An empty dialog has no interactive target and follows a different
            // focus path on older WebViews. Keep the actual modal/back assertions.
            evaluate(scenario, "setTimeout(()=>{const d=document.createElement('dialog');d.id='back-test';d.className='choice-sheet';const b=document.createElement('button');b.type='button';b.textContent='Close';b.autofocus=true;b.onclick=()=>d.close();d.appendChild(b);document.body.appendChild(d);d.showModal()},0);true");
            awaitTrue(scenario, "document.getElementById('back-test')?.open===true && document.activeElement===document.querySelector('#back-test button')");
            InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            awaitTrue(scenario, "!document.getElementById('back-test').open");
            assertEquals("true", evaluate(scenario, "document.querySelector('.nav.active')?.dataset.tab==='settings'"));
            InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            awaitTrue(scenario, "document.querySelector('.nav.active')?.dataset.tab==='list'");
        }
    }
}
