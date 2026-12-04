package app.together.diary;

import android.content.Context;
import android.database.Cursor;
import android.location.Location;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.Collections;
import java.util.UUID;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class TrackQueueTest {
    @Test public void recordingValidatesFixAndPreservesOptionalFields() throws Exception {
        Location fix = new Location("gps");
        fix.setTime(1700000000000L);
        fix.setLatitude(31.25);
        fix.setLongitude(121.21);
        assertNull(TrackService.point(fix, "trip"));
        fix.setAccuracy(5f);
        JSONObject point = TrackService.point(fix, "trip");
        assertEquals("WGS84", point.getString("coordinateSystem"));
        assertEquals("android", point.getString("source"));
        assertEquals("trip", point.getString("segmentId"));
        assertEquals(fix.getTime(), point.getLong("capturedAt"));
        assertFalse(point.has("altitude"));
        fix.setAltitude(3);
        assertEquals(3, TrackService.point(fix, "trip").getDouble("altitude"), 0);
        fix.setLatitude(Double.NaN);
        assertNull(TrackService.point(fix, "trip"));
    }

    @Test public void ciphertextAuthenticatesAndAcknowledgementIsScoped() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        TrackQueue queue = TrackQueue.open(context);
        String owner = UUID.randomUUID().toString(), other = UUID.randomUUID().toString();
        String id = UUID.randomUUID().toString();
        JSONObject point = new JSONObject().put("id", id).put("latitude", 31.25);
        queue.append(owner, point);
        try {
            assertEquals(0, queue.read(other, 1).length());
            queue.acknowledge(other, Collections.singletonList(id));
            assertEquals(31.25, queue.read(owner, 1).getJSONObject(0).getDouble("latitude"), 0);
            byte[] bytes;
            try (Cursor rows = queue.getReadableDatabase().rawQuery("SELECT payload FROM points WHERE id=?", new String[]{id})) {
                assertTrue(rows.moveToFirst());
                bytes = rows.getBlob(0);
            }
            bytes[0] ^= 1;
            queue.getWritableDatabase().execSQL("UPDATE points SET payload=? WHERE id=?", new Object[]{bytes, id});
            try { queue.read(owner, 1); fail("tampered point accepted"); }
            catch (java.security.GeneralSecurityException expected) {}
        } finally {
            queue.acknowledge(owner, Collections.singletonList(id));
        }
        assertEquals(0, queue.count(owner));
    }
}

