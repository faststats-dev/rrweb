---
"@faststats-internal/rrweb-player": patch
---

Migrate the player to Svelte 5 runes and drop the `svelte/legacy` compatibility layer, which makes the bundle smaller. The class API is unchanged. Only replayer options are passed on to the `Replayer` now, not player-only props such as `width` or `tags`.
