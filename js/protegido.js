// Conteúdo protegido por senha: baixa conteudo/protegido/*.bin, confere (HMAC), decifra (AES-CBC) e guarda como pacote local.
// O formato está descrito em ferramentas/proteger.ps1. A senha não é guardada; só as chaves derivadas, não exportáveis.

import { S, salvar, remover, getMeta, setMeta } from './db.js';
import { validarPacote, reconstruir } from './content.js';

const BASE = 'conteudo/protegido/';
const META = 'chaveProtegida'; // { salt (base64), iter, cifra, mac }

export class SenhaErrada extends Error {}

const b64 = u8 => btoa(String.fromCharCode(...u8));
export const desbloqueado = () => !!getMeta(META)?.cifra;

export async function indiceProtegido() {
  const r = await fetch(BASE + 'indice.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('Sem conexão. Tente de novo com internet.');
  const i = await r.json();
  return i.arquivo ? i : null;
}

function ler(buf) {
  const u = new Uint8Array(buf);
  if (u.length < 88 || String.fromCharCode(...u.subarray(0, 4)) !== 'EST1') throw new Error('Arquivo protegido inválido ou incompleto.');
  const iter = new DataView(buf).getUint32(4);
  if (iter < 100000 || iter > 5000000) throw new Error('Arquivo protegido inválido.');
  return { iter, salt: u.slice(8, 24), iv: u.slice(24, 40), ct: u.subarray(40, u.length - 32), corpo: u.subarray(0, u.length - 32), tag: u.subarray(u.length - 32) };
}

async function derivar(senha, { salt, iter }) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha.trim().normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, 512);
  return {
    salt: b64(salt), iter,
    cifra: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-CBC', false, ['decrypt']),
    mac: await crypto.subtle.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']),
  };
}

async function baixar(ind) {
  const r = await fetch(`${BASE}${ind.arquivo}?v=${ind.versao}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('Não foi possível baixar o conteúdo protegido.');
  return ler(await r.arrayBuffer());
}

async function aplicar(ind, dados, chaves) {
  if (!await crypto.subtle.verify('HMAC', chaves.mac, dados.tag, dados.corpo)) throw new SenhaErrada('Senha incorreta.');
  const lista = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: dados.iv }, chaves.cifra, dados.ct)));
  const bons = lista.filter(p => !validarPacote(p).erros.length);
  for (const p of bons) await salvar('custom', { id: p.id, pacote: p, protegido: true, atualizado: Date.now() });
  const ids = new Set(bons.map(p => p.id));
  for (const reg of [...S.custom.values()]) if (reg.protegido && !ids.has(reg.id)) await remover('custom', reg.id);
  await setMeta(META, chaves);
  await setMeta('protegidoVersao', ind.versao);
  reconstruir();
  return bons;
}

export async function desbloquear(senha) {
  if (!globalThis.crypto?.subtle) throw new Error('Abra pelo endereço do site (https) para usar a senha.');
  const ind = await indiceProtegido();
  if (!ind) throw new Error('Ainda não há conteúdo protegido publicado.');
  const dados = await baixar(ind);
  return aplicar(ind, dados, await derivar(senha, dados));
}

// Tira o conteúdo e a chave deste aparelho (o progresso dos cards fica).
export async function bloquear() {
  for (const reg of [...S.custom.values()]) if (reg.protegido) await remover('custom', reg.id);
  await remover('meta', META);
  await remover('meta', 'protegidoVersao');
  reconstruir();
}

// Ao abrir o app: se houver versão nova e o aparelho já estiver desbloqueado, atualiza sozinho.
// Devolve 'atualizado', 'senha' (a senha mudou: precisa digitar de novo) ou null.
export async function atualizarProtegido() {
  if (!desbloqueado()) return null;
  try {
    const ind = await indiceProtegido();
    if (!ind || ind.versao === getMeta('protegidoVersao')) return null;
    const dados = await baixar(ind), chaves = getMeta(META);
    if (b64(dados.salt) !== chaves.salt || dados.iter !== chaves.iter) throw new SenhaErrada();
    await aplicar(ind, dados, chaves);
    return 'atualizado';
  } catch (e) {
    if (!(e instanceof SenhaErrada)) return null; // sem rede: tenta na próxima vez
    await remover('meta', META);
    return 'senha';
  }
}
