#!/usr/bin/env node
// Fork Ânima — confere a seção docs/anima antes de ela chegar ao Ânima Docs
// (docs/anima/referencia/documentacao.mdx). É o que dá para medir sem o
// anima-docs-team ao lado; o build de verdade é o `make docs-check`.
//
//   1. Nenhum .md (o site compila .md como página, e um README de GitHub vira
//      página solta na busca) e todo .mdx tem frontmatter com `title`.
//   2. `<` e `{`/`}` só dentro de código: fora dele o MDX os lê como JSX e o
//      build do site quebra.
//   3. Cada `meta.json` lista páginas e pastas que existem, e toda página .mdx
//      está listada em algum meta.json (senão some do menu sem aviso).
//   4. Links internos `/hub/...` apontam para uma página que existe.
//
// Sai 1 com a lista do que falhou. Sem dependências: roda com o Node do projeto.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const RAIZ = new URL('../../docs/anima/', import.meta.url).pathname;
const SECAO = 'hub';
const erros = [];
const erro = (arquivo, msg) => erros.push(`${relative(process.cwd(), arquivo)}: ${msg}`);

function arquivos(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    return statSync(caminho).isDirectory() ? arquivos(caminho) : [caminho];
  });
}

const todos = arquivos(RAIZ);
const paginas = todos.filter((f) => /\.mdx?$/.test(f));
const metas = todos.filter((f) => f.endsWith('meta.json'));

/** Página → slug do site: docs/anima/producao/imagem.mdx → producao/imagem; index → pasta. */
const slug = (f) => relative(RAIZ, f).replace(/\.mdx?$/, '').replace(/(^|\/)index$/, '');
const slugs = new Set(paginas.map(slug));

// Fora de código: tira frontmatter, blocos cercados (inclusive recuados) e trechos `inline`.
function semCodigo(texto) {
  return texto
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\2[ \t]*$/gm, '')
    .replace(/(`+)[\s\S]*?\1/g, '');
}

for (const f of paginas.filter((p) => p.endsWith('.md'))) {
  erro(f, '.md vira página no Ânima Docs: use .mdx com frontmatter (README de GitHub não cabe aqui)');
}

for (const f of paginas) {
  const texto = readFileSync(f, 'utf8');
  const fm = texto.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) erro(f, 'sem frontmatter (precisa de --- title: ... ---)');
  else if (!/^title:\s*\S/m.test(fm[1])) erro(f, 'frontmatter sem title');

  semCodigo(texto)
    .split('\n')
    .forEach((linha, i) => {
      if (/<[A-Za-z/!]|[{}]/.test(linha)) {
        erro(f, `"<", "{" ou "}" fora de código (o MDX lê como JSX): ${linha.trim().slice(0, 100)}`);
      }
    });

  for (const [, alvo] of texto.matchAll(/\]\((\/[^)\s#]*)(?:#[^)]*)?\)/g)) {
    if (!alvo.startsWith(`/${SECAO}`)) continue; // link para outra seção do Ânima Docs
    const resto = alvo.slice(SECAO.length + 2).replace(/\/$/, '');
    if (!slugs.has(resto)) erro(f, `link para página que não existe: ${alvo}`);
  }
}

const listadas = new Set();
for (const m of metas) {
  const dir = m.slice(0, -'meta.json'.length);
  let meta;
  try {
    meta = JSON.parse(readFileSync(m, 'utf8'));
  } catch (e) {
    erro(m, `JSON inválido: ${e.message}`);
    continue;
  }
  if (!meta.title) erro(m, 'sem title');
  for (const p of meta.pages ?? []) {
    if (p.startsWith('---') || p.startsWith('[') || p === '...') continue;
    const existe = existsSync(join(dir, `${p}.mdx`)) || existsSync(join(dir, `${p}.md`)) || existsSync(join(dir, p, 'meta.json'));
    if (!existe) erro(m, `"${p}" está em pages, mas não existe`);
    listadas.add(relative(RAIZ, join(dir, p)));
  }
}
if (!JSON.parse(readFileSync(join(RAIZ, 'meta.json'), 'utf8')).root) erro(join(RAIZ, 'meta.json'), 'a raiz precisa de "root": true');

for (const f of paginas.filter((p) => p.endsWith('.mdx'))) {
  const r = relative(RAIZ, f).replace(/\.mdx$/, '');
  if (!listadas.has(r)) erro(f, 'página fora de todo meta.json: não aparece no menu');
}

if (erros.length) {
  console.error(`✖ docs/anima: ${erros.length} problema(s)\n  ${erros.join('\n  ')}`);
  process.exit(1);
}
console.log(`✓ docs/anima: ${paginas.length} páginas e ${metas.length} meta.json conferidos`);
