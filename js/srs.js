// Repetição espaçada (variante do SM-2 usada pelo Anki).
// Notas: 1 = Errei, 2 = Difícil, 3 = Bom, 4 = Fácil.
// Estados: new → learning (passos de 1 e 10 min) → review (dias). Erro em review → relearning (10 min).

import { MIN, DIA, inicioDoDia, somarDias } from './util.js';

const EASE_INICIAL = 2.5;
const EASE_MIN = 1.3;
const IVL_MAX = 365 * 3;

export function estadoNovo(id) {
  return { id, state: 'new', step: 0, ease: EASE_INICIAL, ivl: 0, reps: 0, lapses: 0, due: 0, last: 0, first: 0 };
}

function fuzz(ivl) {
  if (ivl < 3) return ivl;
  const f = Math.max(1, Math.round(ivl * 0.05));
  return ivl + Math.round((Math.random() * 2 - 1) * f);
}

function agendarDias(s, ivl, agora, cap) {
  let d = Math.min(IVL_MAX, Math.max(1, Math.round(ivl)));
  if (cap != null) d = Math.min(d, cap);
  s.ivl = d;
  s.state = 'review';
  s.step = 0;
  s.due = inicioDoDia(somarDias(agora, d));
}

// Calcula o novo estado. `cap` = limite de intervalo em dias (prova próxima), ou null.
export function agendar(cartao, nota, agora = Date.now(), cap = null, aleatorio = true) {
  const s = { ...cartao };
  const atrasoDias = s.state === 'review' ? Math.max(0, Math.floor((agora - s.due) / DIA)) : 0;
  s.reps += 1;
  s.last = agora;
  if (!s.first) s.first = agora;
  const fz = aleatorio ? fuzz : x => x;

  if (s.state === 'review') {
    if (nota === 1) {
      s.lapses += 1;
      s.ease = Math.max(EASE_MIN, s.ease - 0.2);
      s.ivl = Math.max(1, Math.round(s.ivl * 0.3));
      s.state = 'relearning';
      s.step = 0;
      s.due = agora + 10 * MIN;
    } else if (nota === 2) {
      s.ease = Math.max(EASE_MIN, s.ease - 0.15);
      agendarDias(s, fz(Math.max(s.ivl + 1, (s.ivl + atrasoDias / 4) * 1.2)), agora, cap);
    } else if (nota === 3) {
      agendarDias(s, fz(Math.max(s.ivl + 2, (s.ivl + atrasoDias / 2) * s.ease)), agora, cap);
    } else {
      s.ease += 0.15;
      agendarDias(s, fz(Math.max(s.ivl + 3, (s.ivl + atrasoDias) * s.ease * 1.3)), agora, cap);
    }
    return s;
  }

  if (s.state === 'relearning') {
    if (nota <= 2) { s.due = agora + 10 * MIN; }
    else agendarDias(s, nota === 4 ? s.ivl + 1 : s.ivl, agora, cap);
    return s;
  }

  // new / learning
  if (nota === 1) { s.state = 'learning'; s.step = 0; s.due = agora + 1 * MIN; }
  else if (nota === 2) { s.state = 'learning'; s.due = agora + (s.step === 0 ? 6 : 10) * MIN; }
  else if (nota === 3) {
    if (s.step === 0) { s.state = 'learning'; s.step = 1; s.due = agora + 10 * MIN; }
    else agendarDias(s, 1, agora, cap);
  } else agendarDias(s, 4, agora, cap);
  return s;
}

// Texto do intervalo previsto em cada botão.
export function previsoes(cartao, agora = Date.now(), cap = null) {
  return [1, 2, 3, 4].map(n => {
    const s = agendar(cartao, n, agora, cap, false);
    return s.state === 'review' ? s.ivl * DIA : s.due - agora;
  });
}

export function estaDevido(c, agora = Date.now()) {
  return c && c.state !== 'new' && c.due <= agora;
}
