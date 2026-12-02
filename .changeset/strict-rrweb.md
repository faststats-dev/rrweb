---
"@faststats-internal/rrweb": patch
"@faststats-internal/rrweb-types": patch
"@faststats-internal/rrweb-utils": patch
"@faststats-internal/rrweb-plugin-console-record": patch
"@faststats-internal/rrweb-plugin-network-record": patch
---

rrweb and the console record plugin now type-check with `strict` on.

- `RecordPlugin.observer` is declared as a method, so a plugin can type its observer's options without a cast.
- `patch` from rrweb-utils infers the type of the original function from the replacement.
- The console plugin's stack parser keeps line and column numbers as the text the stack trace contained.
