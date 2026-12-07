// Just enough of a browser for the app's data modules (js/core.js, js/region.js) to load under node.
// `files` maps a path the app asks for ("data/us/index.json") to the object it should get back;
// paths in `failing` act like a dropped connection. `fetched` records every request.
export const files = {};
export const failing = new Set();
export const fetched = [];

const mem = {};
globalThis.window = globalThis;
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.document = {
  documentElement: { dataset: {} }, body: { appendChild() {} },
  querySelector: () => null, getElementById: () => null,
  createElement: () => ({ setAttribute() {}, append() {}, remove() {} }),
};
globalThis.addEventListener = () => {};
globalThis.dispatchEvent = () => true;
globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
globalThis.fetch = async url => {
  url = String(url);
  fetched.push(url);
  if (failing.has(url)) throw new TypeError("network down");
  if (!(url in files)) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => structuredClone(files[url]) };
};
