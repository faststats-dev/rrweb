import sveltePreprocess from 'svelte-preprocess';

/**
 * Shared by the Vite build (vite-plugin-svelte loads this file) and
 * svelte-check, so both compile components the same way.
 * svelte-preprocess handles `<style global>` in Player.svelte.
 */
/** @type {import('@sveltejs/vite-plugin-svelte').SvelteConfig} */
const config = {
  preprocess: sveltePreprocess({ typescript: true }),
};

export default config;
