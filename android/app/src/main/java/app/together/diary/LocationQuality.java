package app.together.diary;

/** Per-session quality gate. Raw accepted coordinates stay WGS84; no smoothing. */
final class LocationQuality {
    static final class Fix {
        final double latitude, longitude, accuracy;
        final long time, elapsed;
        Fix(double latitude, double longitude, double accuracy, long time, long elapsed) {
            this.latitude = latitude; this.longitude = longitude; this.accuracy = accuracy;
            this.time = time; this.elapsed = elapsed;
        }
    }
    static final class Result {
        final boolean accepted, newSegment;
        Result(boolean accepted, boolean newSegment) {
            this.accepted = accepted; this.newSegment = newSegment;
        }
    }
    private Fix last, candidate;
    private long candidateStart;
    private int candidateCount;

    Result evaluate(Fix fix, long now, long elapsedNow) {
        if (!Double.isFinite(fix.latitude) || !Double.isFinite(fix.longitude)
                || Math.abs(fix.latitude) > 90 || Math.abs(fix.longitude) > 180
                || !Double.isFinite(fix.accuracy) || fix.accuracy <= 0 || fix.accuracy > 500
                || fix.time <= 0 || fix.time < now - 180000 || fix.time > now + 10000
                || fix.elapsed <= 0 || fix.elapsed < elapsedNow - 180000 || fix.elapsed > elapsedNow + 10000)
            return new Result(false, false);
        if (last == null) return save(fix, false);
        if (fix.time <= last.time || fix.elapsed <= last.elapsed) return new Result(false, false);
        long dt = fix.elapsed - last.elapsed;
        if (dt > 600000 || fix.time - last.time > 600000) return save(fix, true);
        double distance = distance(last, fix);
        // GPS/network callbacks often describe the same fix a few milliseconds apart.
        if (dt < 2000 && distance <= Math.max(10, Math.min(last.accuracy, fix.accuracy)))
            return new Result(false, false);
        // 350 m/s allows air travel; subtract both uncertainty radii before screening.
        if (distance - last.accuracy - fix.accuracy > 350 * dt / 1000.0) {
            // Three independent fixes spanning 10 seconds can establish a new anchor.
            // A new segment prevents the discarded anchor from becoming a false route.
            if (candidate != null && fix.elapsed > candidate.elapsed
                    && fix.elapsed - candidate.elapsed >= 2000
                    && fix.elapsed - candidate.elapsed <= 60000
                    && distance(candidate, fix) <= Math.max(100, candidate.accuracy + fix.accuracy)) {
                candidateCount++;
            } else {
                candidateCount = 1;
                candidateStart = fix.elapsed;
            }
            candidate = fix;
            if (candidateCount >= 3 && fix.elapsed - candidateStart >= 10000) return save(fix, true);
            return new Result(false, false);
        }
        return save(fix, false);
    }
    private Result save(Fix fix, boolean split) {
        last = fix; candidate = null; candidateCount = 0;
        return new Result(true, split);
    }
    private static double distance(Fix a, Fix b) {
        double lat = Math.toRadians(b.latitude - a.latitude);
        double lon = Math.toRadians(b.longitude - a.longitude);
        double h = Math.pow(Math.sin(lat / 2), 2) + Math.cos(Math.toRadians(a.latitude))
                * Math.cos(Math.toRadians(b.latitude)) * Math.pow(Math.sin(lon / 2), 2);
        return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
    }
}
