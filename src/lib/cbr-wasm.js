// The unrar program for CBR comics, bundled with the app (no download from elsewhere).
import wasmUrl from 'node-unrar-js/esm/js/unrar.wasm?url';

let wasm = null;
export const rarWasm = () => (wasm ||= fetch(wasmUrl).then((r) => r.arrayBuffer()));
