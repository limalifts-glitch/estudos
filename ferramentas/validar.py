"""Valida o conteúdo antes de publicar (mesmas regras do app, em js/content.js).
Uso (na pasta Estudos):  python -I ferramentas/validar.py
Sai com código 1 se houver erros.
"""
import json
import os
import re
import sys

RAIZ = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
CONT = os.path.join(RAIZ, 'conteudo')
TIPOS_Q = {'multipla', 'certo_errado', 'caso_clinico', 'discursiva'}
TIPOS_SUB = {'multipla', 'certo_errado', 'discursiva'}
DIFS = {'facil', 'medio', 'dificil'}
RE_ID = re.compile(r'^[a-z0-9][a-z0-9-]*$')
RE_CLOZE = re.compile(r'\{\{c(\d+)::([\s\S]+?)\}\}')


def s(v):
    return isinstance(v, str) and v.strip() != ''


def validar_q(q, loc, E, sub):
    if not isinstance(q, dict):
        E.append(f'{loc}: não é um objeto.')
        return
    if sub and q.get('tipo') not in TIPOS_SUB:
        E.append(f'{loc}: tipo inválido para subquestão.')
        return
    if not s(q.get('enunciado')):
        E.append(f'{loc}: falta "enunciado".')
    t = q.get('tipo')
    if t == 'multipla':
        alts = q.get('alternativas')
        if not isinstance(alts, list) or not 2 <= len(alts) <= 6:
            E.append(f'{loc}: "alternativas" deve ter de 2 a 6 itens.')
        else:
            if not all(isinstance(a, dict) and s(a.get('texto')) for a in alts):
                E.append(f'{loc}: toda alternativa precisa de "texto".')
            n = sum(1 for a in alts if isinstance(a, dict) and a.get('correta') is True)
            if n != 1:
                E.append(f'{loc}: deve haver exatamente 1 alternativa correta (há {n}).')
            textos = [a.get('texto', '').strip().lower() for a in alts if isinstance(a, dict)]
            if len(set(textos)) != len(textos):
                E.append(f'{loc}: alternativas repetidas.')
    elif t == 'certo_errado':
        if not isinstance(q.get('resposta'), bool):
            E.append(f'{loc}: "resposta" deve ser true ou false.')
    elif t == 'discursiva':
        if not s(q.get('gabarito')):
            E.append(f'{loc}: falta "gabarito".')


def imagem_ok(src, loc, E):
    if not s(src) or re.match(r'^(data:|https?:)', src):
        return
    caminho = os.path.join(CONT, src.lstrip('./').removeprefix('conteudo/'))
    if not os.path.isfile(caminho):
        E.append(f'{loc}: imagem não encontrada: {src}')


def validar_pacote(p):
    E, W = [], []
    if not isinstance(p, dict):
        return ['não é um objeto JSON'], []
    if not isinstance(p.get('id'), str) or not RE_ID.match(p['id']):
        E.append('"id" ausente ou inválido.')
    for f in ('materia', 'tema'):
        if not s(p.get(f)):
            E.append(f'campo "{f}" ausente.')
    if p.get('grupo') is not None and not s(p.get('grupo')):
        W.append('"grupo" deve ser um texto.')
    if p.get('roteiro') is not None and not s(p.get('roteiro')):
        W.append('"roteiro" deve ser um texto (markdown).')
    qs, cs = p.get('questoes', []), p.get('flashcards', [])
    if not isinstance(qs, list) or not isinstance(cs, list):
        E.append('"questoes" e "flashcards" devem ser listas.')
        return E, W
    if not qs and not cs:
        E.append('pacote vazio.')
    ids = set()
    for i, q in enumerate(qs, 1):
        loc = f'Questão {i} ({q.get("id") if isinstance(q, dict) else "?"})'
        if not isinstance(q, dict):
            E.append(f'{loc}: não é objeto.')
            continue
        if not s(q.get('id')):
            E.append(f'{loc}: falta "id".')
        elif 'q:' + q['id'] in ids:
            E.append(f'{loc}: id repetido.')
        else:
            ids.add('q:' + q['id'])
        if q.get('tipo') not in TIPOS_Q:
            E.append(f'{loc}: tipo inválido.')
            continue
        if q['tipo'] == 'caso_clinico':
            if not s(q.get('caso')):
                E.append(f'{loc}: falta "caso".')
            subs = q.get('subquestoes')
            if not isinstance(subs, list) or not subs:
                E.append(f'{loc}: "subquestoes" vazio.')
            else:
                for j, sq in enumerate(subs, 1):
                    validar_q(sq, f'{loc}, sub {j}', E, True)
                    if isinstance(sq, dict):
                        imagem_ok(sq.get('imagem'), f'{loc}, sub {j}', E)
        else:
            validar_q(q, loc, E, False)
        imagem_ok(q.get('imagem'), loc, E)
        if q.get('dificuldade') is not None and q['dificuldade'] not in DIFS:
            W.append(f'{loc}: dificuldade desconhecida.')
        for x in (q.get('subquestoes') or []) if q['tipo'] == 'caso_clinico' else [q]:
            d = x.get('duvidas') if isinstance(x, dict) else None
            if d is not None and not (isinstance(d, dict) and set(d) <= {'erradas', 'zero', 'banca'} and all(s(v) for v in d.values())):
                W.append(f'{loc}: "duvidas" deve ter só textos em erradas, zero e banca.')
        tem_comentario = any(isinstance(a, dict) and s(a.get('comentario')) for a in q.get('alternativas') or [])
        if q['tipo'] in ('multipla', 'certo_errado') and not s(q.get('explicacao')) and not tem_comentario:
            W.append(f'{loc}: sem explicação nem comentários.')
    for i, c in enumerate(cs, 1):
        loc = f'Card {i} ({c.get("id") if isinstance(c, dict) else "?"})'
        if not isinstance(c, dict):
            E.append(f'{loc}: não é objeto.')
            continue
        if not s(c.get('id')):
            E.append(f'{loc}: falta "id".')
        elif 'c:' + c['id'] in ids:
            E.append(f'{loc}: id repetido.')
        else:
            ids.add('c:' + c['id'])
        t = c.get('tipo', 'basico')
        if t == 'basico':
            if not s(c.get('frente')) or not s(c.get('verso')):
                E.append(f'{loc}: falta "frente" ou "verso".')
        elif t == 'cloze':
            if not s(c.get('texto')) or not RE_CLOZE.search(c['texto']):
                E.append(f'{loc}: texto sem lacunas {{{{c1::...}}}}.')
        else:
            E.append(f'{loc}: tipo inválido.')
        imagem_ok(c.get('imagem'), loc, E)
    return E, W


def main():
    with open(os.path.join(CONT, 'manifest.json'), encoding='utf-8') as f:
        man = json.load(f)
    arqs = [x if isinstance(x, str) else x.get('arquivo') for x in man.get('pacotes', [])]
    erros_total, ids_pacote = 0, {}
    nq = nc = 0
    for a in arqs:
        caminho = os.path.join(CONT, a)
        if not os.path.isfile(caminho):
            print(f'[ERRO] {a}: arquivo listado no manifest não existe')
            erros_total += 1
            continue
        try:
            with open(caminho, encoding='utf-8') as f:
                p = json.load(f)
        except json.JSONDecodeError as e:
            print(f'[ERRO] {a}: JSON inválido — {e}')
            erros_total += 1
            continue
        E, W = validar_pacote(p)
        pid = p.get('id') if isinstance(p, dict) else None
        if pid in ids_pacote:
            E.append(f'id de pacote "{pid}" repetido (também em {ids_pacote[pid]})')
        ids_pacote[pid] = a
        for e in E:
            print(f'[ERRO] {a}: {e}')
        for w in W:
            print(f'[aviso] {a}: {w}')
        erros_total += len(E)
        if not E:
            q = sum(len(x.get('subquestoes', [])) if x.get('tipo') == 'caso_clinico' else 1 for x in p.get('questoes', []))
            c = len(p.get('flashcards', []))
            nq += q
            nc += c
            print(f'[ok]   {a}: {q} questões, {c} flashcards')
    listados = {os.path.normpath(os.path.join(CONT, a)) for a in arqs if a}
    for raiz, _, files in os.walk(CONT):
        for fn in files:
            full = os.path.normpath(os.path.join(raiz, fn))
            if fn.endswith('.json') and fn not in ('manifest.json', 'relatorios.json') and full not in listados and 'protegido' not in raiz:
                print(f'[aviso] {os.path.relpath(full, CONT)}: não está no manifest.json (não será carregado)')
    print(f'\nTotal: {len(arqs)} pacotes, {nq} questões, {nc} flashcards, {erros_total} erro(s).')
    sys.exit(1 if erros_total else 0)


if __name__ == '__main__':
    main()
