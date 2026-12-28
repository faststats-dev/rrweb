---
"@faststats-internal/rrweb": patch
"@faststats-internal/rrweb-record": patch
---

Record same-origin iframes like the page itself: mouse moves are no longer recorded as touch moves, media interactions are recorded, and resizing an iframe is no longer a resize of the page. Style changes of nested CSS rules in iframes, and of keyframes, are recorded with their position instead of `-1`.
