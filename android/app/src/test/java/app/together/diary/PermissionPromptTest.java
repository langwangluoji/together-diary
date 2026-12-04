package app.together.diary;

import org.junit.Test;
import static org.junit.Assert.*;

public class PermissionPromptTest {
    @Test public void onlyActivePluginCanReleaseDialog() {
        PermissionPrompt prompt = new PermissionPrompt();
        Object notification = new Object();
        Object location = new Object();
        assertTrue(prompt.begin(notification));
        assertFalse(prompt.begin(location));
        assertFalse(prompt.begin(notification));
        prompt.finish(location);
        assertFalse(prompt.begin(location));
        prompt.finish(notification);
        assertTrue(prompt.begin(location));
        prompt.finish(notification);
        assertFalse(prompt.begin(notification));
        prompt.finish(location);
        assertTrue(prompt.begin(notification));
    }
}
