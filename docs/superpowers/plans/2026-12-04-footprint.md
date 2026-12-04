# Footprint integration implementation plan

**Goal:** Integrate the approved steplife feature proposal into the existing couple diary, with a map-first responsive UI and verified offline algorithms.
**Architecture:** Keep Capacitor/React/Leaflet and existing account relay. Derive journeys and display geometry from immutable local points; corrections use existing account records. Native Android owns continuous recording. Desktop archives verify before acknowledgment.
**Tech Stack:** TypeScript React IndexedDB, Java Android SQLite, Node desktop archiver.
**Spec:** docs/steplife-deep-integration.md (user explicitly requested all functions and authorized redesign).

## Constraints and decisions
- Retain automatic bound-space sync, optional location consent/pause, WGS84 storage and external navigation.
- Independent rule-based transport recognition, unknown supported, manual override; no proprietary assets/models copied.
- No destructive removal of source points, no nationwide offline basemap promise.
- Palette: paper #f5f8f8, ink #203e43, own rose #bc5079, partner teal #168880, white #ffffff; system Chinese sans, tabular numeric times.
- Desktop: map plus itinerary rail; mobile: map followed by expandable timeline. Primary controls always accessible.
- Reuse current checkout per user workspace choice; final GitHub sync/deployment already authorized in conversation.

## Review focus
Account switches during async sync; GPS glitches or timestamp gaps; overlapping ownership in shared stops; large histories and viewport clipping; archive corruption before receipt.

## Tasks
- [x] Native quality: TrackService and independent LocationQuality tests. Reject stale/duplicate/invalid fixes, mark discontinuity after gaps. Preserve offline queue; test Android build.
- [x] Archive integrity: desktop archive/relay plus tests; verify persisted bytes before receipt, surface capacity and restore validation.
- [x] Journey core: journey.ts and journey.test.ts. Quality screening, stops >=5min within bounded radius, movements and gaps, conservative mode classification, shared stops temporal overlap, time-based playback.
- [x] Map scaling: geometry.ts and tests; zoom-aware simplification/viewport filtering, bounded rendered points, latest positions retained, no joining different owners or discontinuities.
- [x] Experience: TracksPage, JourneyPanel, track stylesheet, App navigation. Date/month/year/all periods, itinerary, corrections and saved places via existing records, record/photo links, shared memories, archive entry.
- [x] Validation: full unit tests, production build, responsive browser checks, Android CI and desktop tests. Review and fix then commit/push, verify deployment and APK artifacts; document real-device limits.

## Review ledger
- Independent review found overlapping stay candidate, antimeridian line and centroid, interrupted place draft, raw-distance/viewport quality mismatch and offline recovery-key omission; all fixed with regressions.
- Local full suite:163/163 pass; production build pass. Browser:390x844 and1280x900, map/history/place form/memory/editor checked. Pages47285163385 and Android47285163657 both passed. APK versionCode17, stable signer verified.
