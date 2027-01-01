# Attendance Dashboard

This page is a separate, authenticated CRC Portal page and does not modify the existing Knack PWA home, Homecell or report workflows.

## Files
- `pages/attendance-dashboard.html` — page shell and chart dependency.
- `js/attendance-dashboard.js` — reads Knack `object_13` using the existing `HomecellData` OAuth/session helper and renders attendance metrics.
- `css/attendance-dashboard.css` — dashboard-only styles.

## Add to navigation
After review and testing, add a link to `/knack-pwa/pages/attendance-dashboard.html` in `components/header.html`.

## Data assumptions
The dashboard reads attendance date `field_234`, attendance choices `field_462`, Member `field_96`, Homecell `field_92`, Church `field_994`, Zone Pastor `field_1027`, Zone Overseer `field_970`, Zone Supervisor `field_1028`, and Homecell Leader `field_1029`. It expects the Knack API's standard formatted and/or `_raw` values for connection fields.

Church attendance choices are Edinburgh AM, Edinburgh PM and Glasgow AM. Homecell attendance is Homecell. Members are counted once per Sunday per category. Consistency bands are calculated independently for Church and Homecell.

## Important
This first PR adds the isolated dashboard page only. It does not alter the main navigation or any existing PWA page. Validate the returned field formats and metric totals against the Knack app before adding the navigation link.
