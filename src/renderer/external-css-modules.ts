import type { Plugin } from "vite";

/** Vite injects development CSS into style tags, blocked by Luna's CSP.
 * Use the same compiled modules through external links during development.
 * Production already extracts CSS and does not run this plugin. */
export function externalCssModules(): Plugin {
  const modules = new Map<string, Record<string, string>>();
  return {
    name: "luna:external-css-modules",
    apply: "serve",
    enforce: "post",
    config() {
      return {
        css: {
          modules: {
            getJSON(file, classes) {
              modules.set(file, classes);
            },
          },
        },
      };
    },
    transform(_code, id) {
      if (!id.endsWith(".module.css")) return;
      const classes = modules.get(id);
      if (!classes) this.error("Missing compiled CSS module: " + id);
      return {
        code: `
          const url = new URL(import.meta.url);
          url.searchParams.set('direct', '');
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = url.href;
          document.head.append(link);
          if (import.meta.hot) import.meta.hot.dispose(() => link.remove());
          export default ${JSON.stringify(classes)};
        `,
        map: null,
      };
    },
  };
}
