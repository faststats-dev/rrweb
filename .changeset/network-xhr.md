---
"@faststats-internal/rrweb-plugin-network-record": patch
---

Recording headers or bodies no longer gets in the way of the page:

- `fetch` returns its response right away instead of waiting up to 500 ms for each recorded body. Response bodies are read in the background, up to 1,000,000 characters or 10 seconds, and marked when truncated. Bodies of `text/event-stream` responses are not recorded.
- Requests always have a status, start and end time, also after the 250 entries that browsers keep. They are measured by the plugin: without its body, a `fetch` request ends when its response headers arrive.
- `XMLHttpRequest.open()` no longer throws for URLs with credentials, and credentials are left out of all recorded URLs.
- Requests that reuse an `XMLHttpRequest` are recorded once, nothing is recorded after stopping, and patches that other code made to `fetch` and `XMLHttpRequest` are kept.
