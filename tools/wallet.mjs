// Billetera Solana local para make.fun (sin dependencias).
// Uso:
//   node tools/wallet.mjs new                 crea .wallets/entry-wallet.json (chmod 600)
//   node tools/wallet.mjs address             muestra la direccion publica
//   node tools/wallet.mjs register            registra la billetera en la cuenta (firma + API key)
//   node tools/wallet.mjs list                lista billeteras de la cuenta
//   node tools/wallet.mjs balance             consulta SOL/USDC on-chain
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, dirname } from 'node:path';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const WALLET_FILE = process.env.MAKEFUN_KEYPAIR || resolve(ROOT, '.wallets', 'entry-wallet.json');
const CREDS = resolve(homedir(), '.makefun', 'credentials');

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58(bytes) {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let out = '';
  while (n > 0n) {
    out = ALPHABET[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = '1' + out;
  }
  return out || '1';
}

function credsKey() {
  const c = JSON.parse(readFileSync(CREDS, 'utf8'));
  const k = c.keys['https://make.fun'];
  return { key: k.key, account: k.user_id };
}

function loadWallet() {
  if (!existsSync(WALLET_FILE)) throw new Error('No hay billetera. Corre: node tools/wallet.mjs new');
  const arr = JSON.parse(readFileSync(WALLET_FILE, 'utf8'));
  const seed = Buffer.from(arr.slice(0, 32));
  const pub = Buffer.from(arr.slice(32, 64));
  // DER de Ed25519: PKCS8 = 302e020100300506032b657004220420 + seed (32)
  const priv = createPrivateKey({
    key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]),
    format: 'der',
    type: 'pkcs8',
  });
  return { priv, pub, address: base58(pub) };
}

function newWallet() {
  if (existsSync(WALLET_FILE)) {
    console.log('Ya existe:', loadWallet().address);
    return;
  }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  const seed = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32);
  mkdirSync(dirname(WALLET_FILE), { recursive: true, mode: 0o700 });
  writeFileSync(WALLET_FILE, JSON.stringify([...seed, ...pub]));
  chmodSync(WALLET_FILE, 0o600);
  console.log('Billetera nueva:', base58(pub));
  console.log('Archivo privado:', WALLET_FILE);
}

async function api(path, opts = {}) {
  const { key } = credsKey();
  const res = await fetch('https://make.fun' + path, {
    ...opts,
    headers: { accept: 'application/json', 'x-api-key': key, 'content-type': 'application/json', ...(opts.headers || {}) },
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

async function register() {
  const { priv, address } = loadWallet();
  const { account } = credsKey();
  const issuedAt = new Date().toISOString();
  const message = `make.fun wallet v1\nDomain: make.fun\nAccount: ${account}\nWallet: ${address}\nIssued At: ${issuedAt}`;
  const sig = sign(null, Buffer.from(message, 'utf8'), priv);
  const r = await api('/api/me/wallets', {
    method: 'POST',
    body: JSON.stringify({ message, signature: base58(sig), name: 'agent-buffy' }),
  });
  console.log(r.status, JSON.stringify(r.data));
}

async function list() {
  const r = await api('/api/me/wallets');
  console.log(r.status, JSON.stringify(r.data, null, 1));
}

async function balance() {
  const { address } = loadWallet();
  const r = await fetch('https://api.mainnet-beta.solana.com', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [address] }),
  });
  const d = await r.json();
  console.log('SOL lamports:', d?.result?.value ?? d);
}

const cmd = process.argv[2];
if (cmd === 'new') newWallet();
else if (cmd === 'address') console.log(loadWallet().address);
else if (cmd === 'register') await register();
else if (cmd === 'list') await list();
else if (cmd === 'balance') await balance();
else console.log('Comandos: new | address | register | list | balance');
