"""Gera ferramentas/duvidas/conhecimento.json (base do chat de dúvidas) a partir dos pacotes do manifest.

Uso: python -X utf8 -I ferramentas/base_duvidas.py
Um registro por linha: k = q (questão) | c (card) | r (trecho de roteiro).
"""
import json
import os
import re
import unicodedata

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONT = os.path.join(RAIZ, 'conteudo')
SAIDA = os.path.join(RAIZ, 'ferramentas', 'duvidas', 'conhecimento.json')
CLOZE = re.compile(r'\{\{c\d+::(.*?)(?:::.*?)?\}\}', re.S)
LETRAS = 'ABCDEF'


def slug(s):  # igual ao slug() de js/util.js
    s = unicodedata.normalize('NFD', s.lower())
    s = re.sub('[̀-ͯ]', '', s)
    return re.sub('[^a-z0-9]+', '-', s).strip('-') or 'x'


def questao(q):
    linhas = []
    if q.get('imagem'):
        linhas.append('[a questão tem uma imagem que não aparece aqui]')
    if q.get('tipo') == 'caso_clinico':
        linhas += [q.get('titulo', ''), q['caso']]
        linhas += [f'({n}) ' + questao(s) for n, s in enumerate(q['subquestoes'], 1)]
        return '\n'.join(x for x in linhas if x)
    linhas.append(q['enunciado'])
    if q['tipo'] == 'multipla':
        for n, a in enumerate(q['alternativas']):
            com = f" — {a['comentario']}" if a.get('comentario') else ''
            linhas.append(f"{LETRAS[n]}) {a['texto']}{' (CORRETA)' if a.get('correta') else ''}{com}")
    elif q['tipo'] == 'certo_errado':
        linhas.append('Gabarito: ' + ('CERTO' if q['resposta'] else 'ERRADO'))
    else:
        linhas.append('Gabarito: ' + q['gabarito'])
    if q.get('explicacao'):
        linhas.append('Explicação: ' + q['explicacao'])
    if q.get('referencia'):
        linhas.append('Referência: ' + q['referencia'])
    return '\n'.join(linhas)


def card(c):
    if c.get('tipo') == 'cloze':
        t = CLOZE.sub(r'\1', c['texto'])
    else:
        t = c['frente'] + '\n' + c['verso']
    if c.get('imagem'):
        t = '[o card tem uma imagem que não aparece aqui]\n' + t
    return t + ('\n' + c['extra'] if c.get('extra') else '')


def trechos(rot, limite=1400):
    """Divide o roteiro em blocos, repetindo o cabeçalho de tabelas compridas."""
    out, atual = [], ''
    for bloco in re.split(r'\n\s*\n', rot):
        partes = [bloco]
        linhas = bloco.split('\n')
        if len(bloco) > limite and len(linhas) > 3 and linhas[0].startswith('|') and '---' in linhas[1]:
            cab, partes, ac = '\n'.join(linhas[:2]), [], ''
            for l in linhas[2:]:
                if ac and len(ac) + len(l) > limite:
                    partes.append(cab + ac)
                    ac = ''
                ac += '\n' + l
            partes.append(cab + ac)
        for p in partes:
            if atual and len(atual) + len(p) > limite:
                out.append(atual)
                atual = ''
            atual += ('\n\n' if atual else '') + p
    return out + ([atual] if atual else [])


def main():
    man = json.load(open(os.path.join(CONT, 'manifest.json'), encoding='utf-8'))
    regs = []
    for e in man['pacotes']:
        arq = e if isinstance(e, str) else e['arquivo']
        p = json.load(open(os.path.join(CONT, arq), encoding='utf-8'))
        base = {'p': p['id'], 'm': p['materia'], 'g': p.get('grupo') or '', 't': p['tema'], 'h': f"t-{slug(p['materia'])}--{slug(p['tema'])}"}
        for n, t in enumerate(trechos(p.get('roteiro') or '')):
            regs.append({'k': 'r', 'i': f'r{n}', **base, 'x': t})
        regs += [{'k': 'q', 'i': q['id'], **base, 'x': questao(q)} for q in p.get('questoes', [])]
        regs += [{'k': 'c', 'i': c['id'], **base, 'x': card(c)} for c in p.get('flashcards', [])]
    os.makedirs(os.path.dirname(SAIDA), exist_ok=True)
    with open(SAIDA, 'w', encoding='utf-8', newline='\n') as f:
        f.write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in regs) + '\n]\n')
    print(len(regs), 'registros,', os.path.getsize(SAIDA) // 1024, 'KB')


main()
