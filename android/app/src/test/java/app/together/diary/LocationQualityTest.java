package app.together.diary;
import org.junit.Test;
import static org.junit.Assert.*;
public class LocationQualityTest {
    private static final long T = 1700000000000L;
    private LocationQuality.Fix fix(long dt, double lat, double lon, double accuracy) {
        return new LocationQuality.Fix(lat, lon, accuracy, T + dt, 1000000 + dt);
    }
    private LocationQuality.Result accept(LocationQuality q, long dt, double lat, double lon) {
        return q.evaluate(fix(dt, lat, lon, 10), T + dt, 1000000 + dt);
    }
    @Test public void rejectsInvalidAndUncertainPositions() {
        for (double accuracy : new double[]{-1, 0, 501, Double.NaN})
            assertFalse(new LocationQuality().evaluate(fix(0,31,121,accuracy),T,1000000).accepted);
        assertFalse(accept(new LocationQuality(),0,91,121).accepted);
    }
    @Test public void rejectsOldAndFutureCallbacksUsingBothClocks() {
        LocationQuality q = new LocationQuality();
        assertFalse(q.evaluate(fix(-180001,31,121,10),T,1000000).accepted);
        assertFalse(q.evaluate(fix(10001,31,121,10),T,1000000).accepted);
        assertFalse(q.evaluate(new LocationQuality.Fix(31,121,10,T,1),T,1000000).accepted);
    }
    @Test public void rejectsDuplicatesAndOutOfOrderButRetainsStationarySamples() {
        LocationQuality q = new LocationQuality();
        assertTrue(accept(q,0,31,121).accepted);
        assertFalse(accept(q,0,31,121).accepted);
        assertFalse(accept(q,-1,31,121).accepted);
        assertFalse(accept(q,1000,31,121).accepted);
        assertTrue(accept(q,60000,31,121).accepted);
    }
    @Test public void isolatesSpikeAndRecoversOriginalRoute() {
        LocationQuality q = new LocationQuality();
        accept(q,0,31,121);
        assertFalse(accept(q,5000,35,115).accepted);
        LocationQuality.Result result = accept(q,10000,31.0001,121);
        assertTrue(result.accepted);
        assertFalse(result.newSegment);
    }
    @Test public void recoversFromBadInitialAnchorAfterCorroboration() {
        LocationQuality q = new LocationQuality();
        accept(q,0,35,115);
        assertFalse(accept(q,5000,31,121).accepted);
        assertFalse(accept(q,10000,31.00001,121).accepted);
        LocationQuality.Result result = accept(q,15000,31.00002,121);
        assertTrue(result.accepted);
        assertTrue(result.newSegment);
    }
    @Test public void splitsLongGapsInsteadOfDrawingCrossCountryLines() {
        LocationQuality q = new LocationQuality();
        accept(q,0,31,121);
        LocationQuality.Result result = accept(q,600001,35,115);
        assertTrue(result.accepted);
        assertTrue(result.newSegment);
    }
    @Test public void retainsFastTravelAndAntimeridianCrossing() {
        LocationQuality q = new LocationQuality();
        accept(q,0,0,179.99);
        // About 2.2 km in ten seconds: plausible aircraft, not a world-spanning jump.
        assertTrue(accept(q,10000,0,-179.99).accepted);
    }
    @Test public void newSessionDoesNotInheritAnotherAccountsAnchor() {
        LocationQuality first = new LocationQuality(), second = new LocationQuality();
        accept(first,0,35,115);
        assertFalse(accept(first,5000,31,121).accepted);
        assertTrue(accept(second,5000,31,121).accepted);
    }
    @Test public void dispersedGlitchesDoNotCorroborateRecovery() {
        LocationQuality q = new LocationQuality();
        accept(q,0,31,121);
        assertFalse(accept(q,5000,35,115).accepted);
        assertFalse(accept(q,10000,40,110).accepted);
        assertFalse(accept(q,15000,45,105).accepted);
        assertTrue(accept(q,20000,31,121).accepted);
    }    @Test public void stationaryDailyFixesKeepTwentyMinutesOfStayEvidence() {
        LocationQuality quality = new LocationQuality();
        for (int minute=0; minute<=20; minute++) {
            LocationQuality.Result result=accept(quality,minute*60000L,31,121);
            assertTrue(result.accepted);
            assertFalse(result.newSegment);
        }
    }
}
