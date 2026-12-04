package app.together.diary;
import android.net.Uri;
import org.junit.Test;
import static org.junit.Assert.*;
public class MapTargetTest {
 @Test public void routePreviewDropsUntrustedExtras() {
  Uri u=MapTarget.appUri(Uri.parse("amapuri://route/plan/?dlat=31.2&dlon=121.4&dev=1&t=9&evil=1"));
  assertEquals("/plan/",u.getPath()); assertEquals("0",u.getQueryParameter("t")); assertNull(u.getQueryParameter("evil")); assertNull(u.getQueryParameter("slat"));
 }
 @Test public void markerRemainsMarker() {
  Uri u=MapTarget.appUri(Uri.parse("androidamap://viewMap?lat=31.2&lon=121.4&dev=1"));
  assertEquals("viewMap",u.getHost()); assertEquals("1",u.getQueryParameter("dev"));
 }
 @Test public void navigationAndInvalidCoordinatesRejected() {
  for(String s:new String[]{"androidamap://navi?lat=31&lon=121&dev=1","androidamap://viewMap?lat=NaN&lon=121&dev=1","amapuri://route/plan/?dlat=91&dlon=121&dev=1","androidamap://viewMap?lat=31&lon=121&dev=0"}) {
   try {MapTarget.appUri(Uri.parse(s));fail("Must reject unsafe URI");} catch(IllegalArgumentException expected){}
  }
 }
}
