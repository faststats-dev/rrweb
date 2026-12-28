---
"@faststats-internal/rrweb": patch
"@faststats-internal/rrweb-record": patch
"@faststats-internal/rrweb-snapshot": patch
"@faststats-internal/rrweb-types": patch
"@faststats-internal/rrweb-plugin-canvas-webrtc-record": patch
---

The recorder uses less memory and time:

- It no longer keeps a serialized copy of the page. `record.mirror`, and the `nodeMirror` that plugins get, only map nodes to ids and back, without `getMeta`, `getIds` and `replace`.
- Canvases that are never added to the page, and the contexts and objects used to draw, are released. At most 10,000 commands are kept for a canvas that is not in the page.
- Calls on 2D contexts, and changes to form fields made by scripts, no longer start a timer each, and animation frames are only requested after a canvas changed.
