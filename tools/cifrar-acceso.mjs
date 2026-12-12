// Genera assets/vault.js: cifra la configuración del portal con usuario y contraseña.
// Uso:  ECO_USER=... ECO_PASS=... node tools/cifrar-acceso.mjs config.json
// config.json contiene los IDs de Drive y NO se sube al repositorio.
import {readFileSync, writeFileSync} from 'node:fs';
import {webcrypto as c} from 'node:crypto';

const {ECO_USER, ECO_PASS} = process.env;
const file = process.argv[2];
if (!ECO_USER || !ECO_PASS || !file) {
  console.error('Faltan ECO_USER, ECO_PASS o la ruta de config.json');
  process.exit(1);
}
const enc = new TextEncoder(), iter = 600000;
const salt = c.getRandomValues(new Uint8Array(16)), iv = c.getRandomValues(new Uint8Array(12));
const base = await c.subtle.importKey('raw', enc.encode(ECO_USER.trim().toLowerCase() + '\n' + ECO_PASS), 'PBKDF2', false, ['deriveKey']);
const key = await c.subtle.deriveKey({name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter}, base, {name: 'AES-GCM', length: 256}, false, ['encrypt']);
const data = await c.subtle.encrypt({name: 'AES-GCM', iv}, key, enc.encode(JSON.stringify(JSON.parse(readFileSync(file, 'utf8')))));
const b64 = b => Buffer.from(b).toString('base64');
writeFileSync(new URL('../assets/vault.js', import.meta.url), `window.ECO_VAULT=${JSON.stringify({iter, salt: b64(salt), iv: b64(iv), data: b64(data)})};\n`);
console.log('assets/vault.js actualizado');
