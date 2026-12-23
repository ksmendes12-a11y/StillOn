// Testes do servidor sem internet e sem chave real: a IA é simulada.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { Miniflare, Response } from 'miniflare';
const O = 'https://stillon.com.br', ler = n => fs.readFileSync(new URL('../src/' + n, import.meta.url), 'utf8');
/* cabeçalho de JPEG com o tamanho pedido; o servidor só confere o formato e os pixels */
const foto = (l = 1200, a = 1568) => { const b = Buffer.alloc(600); b.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, a >> 8, a & 255, l >> 8, l & 255]); return b.toString('base64'); };
const ap = n => n.toString(16).padStart(32, '0');
const OK = { ficha: true, treinos: [{ nome: 'A', itens: [{ texto: 'Leg 4x12', nome: 'Leg', series: 4, repeticoes: '12', obs: '', duvida: false }] }], resto: [] };
const msg = (o = OK, u = { input_tokens: 2000, output_tokens: 600 }, stop = 'end_turn') => new Response(JSON.stringify({ stop_reason: stop, content: [{ type: 'text', text: JSON.stringify(o) }], usage: u }), { headers: { 'content-type': 'application/json' } });
async function sobe(t, vars = {}, ia = () => msg()) {
  const ch = []; const m = new Miniflare({ modules: [{ type: 'ESModule', path: 'worker.js', contents: ler('worker.js') }, { type: 'ESModule', path: 'taco.js', contents: ler('taco.js') }], compatibilityDate: '2026-07-01', durableObjects: { COFRE: { className: 'Cofre', useSQLite: true } },
    bindings: { LIGADO: 'sim', TETO_MES_BRL: '50', TETO_DIA_BRL: '5', MAX_POR_APARELHO: '5', MAX_POR_REDE: '15', TETO_REFEICAO_MES_BRL: '35', MAX_REFEICAO_POR_APARELHO: '10', MAX_REFEICAO_POR_REDE: '40', MODELO: 'claude-haiku-5-5', PRECO_ENTRADA_USD: '0.10', PRECO_SAIDA_USD: '0.50', COTACAO_BRL: '7.50', ORIGENS: O, CHAVE_IA: 'falsa-so-teste', SEGREDO: 'segredo-de-teste', CHAVE_ADMIN: 'admin-de-teste-123456789012', ...vars },
    outboundService: async r => { ch.push({ url: r.url, h: Object.fromEntries(r.headers), b: await r.json() }); return ia(ch.length); } });
  t.after(() => m.dispose());
  const le = (o = {}) => m.dispatchFetch('https://x' + (o.rota || '/ficha'), { method: 'POST', headers: { Origin: o.origem || O, 'CF-Connecting-IP': o.ip || '1.1.1.1', 'Content-Type': 'application/json' }, body: o.corpo || JSON.stringify({ aparelho: ap(o.n ?? 1), imagem: o.img || foto() }) });
  const gasto = async () => (await m.dispatchFetch('https://x/gasto', { headers: { Authorization: 'Bearer admin-de-teste-123456789012' } })).json();
  return { m, ch, le, gasto };
}
const R = 0.0315; // reserva de uma leitura: (12000*0,10 + 6000*0,50)/1e6 * 7,50

test('leitura normal cobra o custo real, não a reserva', async t => {
  const s = await sobe(t); const r = await s.le(); assert.equal(r.status, 200); const j = await r.json(); assert.equal(j.treinos[0].itens[0].series, 4); assert.equal(r.headers.get('access-control-allow-origin'), O);
  assert.ok(Math.abs((await s.gasto()).mes.reais - (2000 * .1 + 600 * .5) / 1e6 * 7.5) < 1e-5); assert.equal(s.ch[0].b.max_tokens, 6000); assert.ok(!JSON.stringify(j).includes('falsa'));
});
test('100 pedidos ao mesmo tempo: nunca passa do teto do mês', async t => {
  const s = await sobe(t, { TETO_MES_BRL: String(R * 10.5), TETO_DIA_BRL: '50', MAX_POR_APARELHO: '1000', MAX_POR_REDE: '1000' }, async () => { await new Promise(r => setTimeout(r, 150)); return msg(OK, { input_tokens: 12000, output_tokens: 6000 }); });
  const rs = await Promise.all(Array.from({ length: 100 }, (_, i) => s.le({ n: i }))); assert.equal(rs.filter(r => r.status === 200).length, 10); assert.equal(s.ch.length, 10);
  assert.equal((await rs.find(r => r.status === 429).json()).erro, 'teto_mes'); const g = await s.gasto(); assert.ok(g.mes.reais <= R * 10.5, String(g.mes.reais)); assert.equal((await s.le({ n: 500 })).status, 429); assert.equal(s.ch.length, 10);
});
test('teto do dia', async t => { const s = await sobe(t, { TETO_DIA_BRL: String(R * 2.2), MAX_POR_APARELHO: '99' }, () => msg(OK, { input_tokens: 12000, output_tokens: 6000 })); assert.deepEqual([(await s.le()).status, (await s.le()).status], [200, 200]); const r = await s.le(); assert.equal((await r.json()).erro, 'teto_dia'); assert.equal(s.ch.length, 2); });
test('limite por aparelho e por conexão', async t => {
  const s = await sobe(t); for (let i = 0; i < 5; i++) assert.equal((await s.le()).status, 200); assert.equal((await (await s.le()).json()).erro, 'limite_pessoa');
  for (let i = 0; i < 10; i++) assert.equal((await s.le({ n: 100 + i })).status, 200); assert.equal((await (await s.le({ n: 200 })).json()).erro, 'limite_pessoa'); assert.equal((await s.le({ n: 201, ip: '2.2.2.2' })).status, 200);
});
test('sem resposta ou erro interno da IA: a reserva fica contada', async t => { const s = await sobe(t, {}, n => { if (n === 1) return new Response('x', { status: 529 }); throw new Error('queda'); }); assert.equal((await s.le()).status, 502); assert.ok((await s.le()).status >= 500); assert.ok(Math.abs((await s.gasto()).mes.reais - 2 * R) < 1e-5); });
test('IA recusa o pedido: devolve a reserva', async t => { const s = await sobe(t, {}, () => new Response('{}', { status: 401 })); assert.equal((await s.le()).status, 502); assert.equal((await s.gasto()).mes.reais, 0); });
test('resposta cortada não vira ficha, mas é cobrada', async t => { const s = await sobe(t, {}, () => msg(OK, { input_tokens: 2000, output_tokens: 6000 }, 'max_tokens')); assert.equal((await s.le()).status, 502); assert.ok((await s.gasto()).mes.reais > 0.02); });
test('foto que não é ficha', async t => { const s = await sobe(t, {}, () => msg({ ficha: false, treinos: [], resto: [] })); assert.equal((await (await s.le()).json()).erro, 'nao_e_ficha'); });
test('recusa sem chamar a IA: outro site, imagem ruim, grande demais, corpo inválido', async t => {
  const s = await sobe(t); assert.equal((await s.le({ origem: 'https://outro.com' })).status, 403); assert.equal((await s.le({ img: Buffer.alloc(600).toString('base64') })).status, 400); assert.equal((await s.le({ img: foto(5000, 5000) })).status, 400); assert.equal((await s.le({ corpo: 'x' })).status, 400); assert.equal((await s.le({ corpo: 'x'.repeat(3e6) })).status, 413); assert.equal(s.ch.length, 0); assert.equal((await s.gasto()).mes.reais, 0);
});
test('desligado, sem chave ou com teto inválido: não chama a IA', async t => { for (const v of [{ LIGADO: 'nao' }, { CHAVE_IA: '' }, { TETO_MES_BRL: 'abc' }, { TETO_MES_BRL: '0' }, { COTACAO_BRL: '' }]) { const s = await sobe(t, v); assert.equal((await (await s.le()).json()).erro, 'desligado'); assert.equal(s.ch.length, 0); } });
test('gasto só com a chave da responsável', async t => { const s = await sobe(t); assert.equal((await s.m.dispatchFetch('https://x/gasto')).status, 403); const g = await s.gasto(); assert.equal(g.teto_mes, 50); });

const item = o => ({ nome: 'Arroz', taco: 3, gramas: 150, medida: '6 colheres', kcal100: null, prot100: null, duvida: '', ...o });
const PR = (...i) => ({ comida: true, confianca: 'media', itens: i });
const come = o => ({ rota: '/refeicao', ...o }); const txt = (t, n = 1) => ({ rota: '/refeicao', corpo: JSON.stringify({ aparelho: ap(n), texto: t }) });
test('refeição: valores da TACO, não os da IA', async t => {
  const s = await sobe(t, {}, () => msg(PR(item({ kcal100: 999, prot100: 50 }), item({ nome: 'Whey', taco: null, kcal100: 400, prot100: 80, gramas: 30 }), item({ nome: 'X', taco: 99999, kcal100: 20, prot100: 90 }))));
  const j = await (await s.le(come())).json(); assert.deepEqual([j.itens[0].k100, j.itens[0].p100, j.itens[0].fonte], [128, 2.5, 'taco']); assert.deepEqual([j.itens[1].k100, j.itens[1].fonte], [400, 'ia']); assert.equal(j.itens[2].k100, null, 'valor impossível não passa'); assert.equal(s.ch[0].b.max_tokens, 3000);
});
test('refeição por texto e pedidos inválidos', async t => {
  const s = await sobe(t, {}, () => msg(PR(item()))); assert.equal((await s.le(txt('arroz e feijão'))).status, 200); assert.equal(s.ch[0].b.messages[0].content.length, 1);
  assert.equal((await s.le(txt('a'.repeat(601)))).status, 400); assert.equal((await s.le(txt(' '))).status, 400); assert.equal((await s.le({ corpo: JSON.stringify({ aparelho: ap(1), texto: 'arroz' }) })).status, 400, 'texto não vale na ficha'); assert.equal(s.ch.length, 1);
});
test('refeições têm teto próprio e não gastam a parte das fichas', async t => {
  const RR = (18000 * .1 + 3000 * .5) / 1e6 * 7.5; const s = await sobe(t, { TETO_REFEICAO_MES_BRL: String(RR * 5.5), MAX_REFEICAO_POR_APARELHO: '99', MAX_REFEICAO_POR_REDE: '999' }, async () => { await new Promise(r => setTimeout(r, 80)); return msg(PR(item()), { input_tokens: 18000, output_tokens: 3000 }); });
  const rs = await Promise.all(Array.from({ length: 40 }, (_, i) => s.le(come({ n: i })))); assert.equal(rs.filter(r => r.status === 200).length, 5); assert.equal((await rs.find(r => r.status === 429).json()).erro, 'teto_mes');
  const g = await s.gasto(); assert.ok(g.refeicoes_mes.reais <= RR * 5.5); assert.notEqual((await s.le({ n: 77 })).status, 429, 'ficha continua liberada');
});
test('teto geral vale para tudo somado', async t => { const s = await sobe(t, { TETO_MES_BRL: '0.04', TETO_REFEICAO_MES_BRL: '35' }, () => msg(PR(item()), { input_tokens: 18000, output_tokens: 3000 })); assert.equal((await s.le(come())).status, 200); assert.equal((await (await s.le()).json()).erro, 'teto_mes'); });
test('limites por dia são separados', async t => { const s = await sobe(t, { MAX_REFEICAO_POR_APARELHO: '1' }, () => msg(PR(item()))); assert.equal((await s.le(come())).status, 200); assert.equal((await (await s.le(come())).json()).erro, 'limite_pessoa'); });
test('foto sem comida', async t => { const s = await sobe(t, {}, () => msg({ comida: false, confianca: 'baixa', itens: [] })); assert.equal((await (await s.le(come())).json()).erro, 'nao_e_comida'); });
test('crédito acabou: avisa que está desligado e não conta gasto', async t => { const s = await sobe(t, {}, () => new Response(JSON.stringify({ error: { message: 'Your credit balance is too low to access the API' } }), { status: 400 })); assert.equal((await (await s.le()).json()).erro, 'desligado'); assert.equal((await s.gasto()).mes.reais, 0); });
