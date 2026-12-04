import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = {};
vm.runInNewContext(readFileSync(new URL('../edicao-logica.js', import.meta.url), 'utf8'), ctx);
const { ETAPAS, etapaDe, caminhoTarefa, timecode, ehPastaSaida, tamanhoLegivel, prazoInfo, nomeWindows, nomesUnicos, planoRetomada, inicioDoRange, tokenValido, esperaTentativa, ehNativoGoogle, deveRepetir, podeExcluirVersao, linhasSubida, velocidade, tempoLegivel, textoProgresso, amostrar, lerCopiaBH } = ctx;

test('ETAPAS na ordem da linha do tempo', () => {
  assert.deepEqual(Array.from(ETAPAS, (e) => e.id), ['a_fazer', 'em_edicao', 'para_revisar', 'aprovado']);
});

test('etapaDe: ajustes pedidos aparece como Em edição', () => {
  assert.equal(etapaDe('a_fazer'), 'a_fazer');
  assert.equal(etapaDe('em_edicao'), 'em_edicao');
  assert.equal(etapaDe('para_revisar'), 'para_revisar');
  assert.equal(etapaDe('ajustes'), 'em_edicao');
  assert.equal(etapaDe('aprovado'), 'aprovado');
});

test('caminhoTarefa a partir dos eventos', () => {
  const ev = [{ tipo: 'criada' }, { tipo: 'comecou' }, { tipo: 'versao', versao: 1 }, { tipo: 'ajustes', versao: 1 }, { tipo: 'versao', versao: 2 }, { tipo: 'aprovada', versao: 2 }];
  assert.deepEqual(Array.from(caminhoTarefa(ev)), ['a_fazer', 'em_edicao', 'para_revisar', 'em_edicao', 'para_revisar', 'aprovado']);
  assert.deepEqual(Array.from(caminhoTarefa([{ tipo: 'status', texto: 'ajustes' }])), ['a_fazer', 'em_edicao']);
  assert.deepEqual(Array.from(caminhoTarefa([])), ['a_fazer']);
});

test('timecode', () => {
  assert.equal(timecode(0), '00:00');
  assert.equal(timecode(134.6), '02:14');
  assert.equal(timecode(3725), '1:02:05');
  assert.equal(timecode(null), '');
});

test('ehPastaSaida reconhece 06 Saída com ou sem acento', () => {
  for (const nome of ['06 Saída', '06 Saida', '06 SAÍDA', '6 saida', '06  Saída ']) assert.equal(ehPastaSaida(nome), true, nome);
  for (const nome of ['05 Projetos', 'Saída antiga', '06 Saídas velhas']) assert.equal(ehPastaSaida(nome), false, nome);
});

test('tamanhoLegivel', () => {
  assert.equal(tamanhoLegivel(0), '0 B');
  assert.equal(tamanhoLegivel(1536), '1,5 KB');
  assert.equal(tamanhoLegivel(734003200), '700 MB');
  assert.equal(tamanhoLegivel(2147483648), '2,0 GB');
  assert.equal(tamanhoLegivel(null), '');
});

test('prazoInfo', () => {
  assert.deepEqual({ ...prazoInfo('2026-11-30', '2026-11-23') }, { texto: 'até 30/11', data: '30/11', dias: 7, atrasado: false, urgente: false });
  assert.deepEqual({ ...prazoInfo('2026-11-25', '2026-11-23') }, { texto: 'vence em 2 dias', data: '25/11', dias: 2, atrasado: false, urgente: true });
  assert.deepEqual({ ...prazoInfo('2026-11-24', '2026-11-23') }, { texto: 'vence amanhã', data: '24/11', dias: 1, atrasado: false, urgente: true });
  assert.deepEqual({ ...prazoInfo('2026-11-23', '2026-11-23') }, { texto: 'vence hoje', data: '23/11', dias: 0, atrasado: false, urgente: true });
  assert.deepEqual({ ...prazoInfo('2026-11-20', '2026-11-23') }, { texto: 'venceu 20/11', data: '20/11', dias: -3, atrasado: true, urgente: false });
  assert.equal(prazoInfo('2026-12-01', '2026-11-29').dias, 2); // virada de mês
  assert.equal(prazoInfo(null, '2026-11-23'), null);
});

const { planoDaCasa, jaNoDrive } = ctx;

test('planoDaCasa: nome da casa, pastas em ordem e arquivos ocultos fora', () => {
  const plano = planoDaCasa([
    { caminho: '09 CASA 12 RB/01 Brutas/A001.MP4', tamanho: 100 },
    { caminho: '09 CASA 12 RB/01 Brutas/Drone/DJI_01.MP4', tamanho: 50 },
    { caminho: '09 CASA 12 RB/.DS_Store', tamanho: 6 },
    { caminho: '09 CASA 12 RB/01 Brutas/._A001.MP4', tamanho: 4 },
    { caminho: '09 CASA 12 RB/07 Roteiro/roteiro.pdf', tamanho: 10 },
    { caminho: '09 CASA 12 RB/.git/config', tamanho: 1 },
  ]);
  assert.equal(plano.casa, '09 CASA 12 RB');
  assert.deepEqual(Array.from(plano.pastas), ['01 Brutas', '01 Brutas/Drone', '07 Roteiro']);
  assert.deepEqual(Array.from(plano.arquivos, (a) => [a.pasta, a.nome, a.tamanho]), [
    ['01 Brutas', 'A001.MP4', 100],
    ['01 Brutas/Drone', 'DJI_01.MP4', 50],
    ['07 Roteiro', 'roteiro.pdf', 10],
  ]);
  assert.equal(plano.total, 160);
});

test('planoDaCasa: arquivo direto na pasta da casa fica na raiz da casa', () => {
  const plano = planoDaCasa([{ caminho: 'CASA/leia.txt', tamanho: 3 }]);
  assert.deepEqual(Array.from(plano.pastas), []);
  assert.equal(plano.arquivos[0].pasta, '');
});

test('planoDaCasa vazio', () => {
  const plano = planoDaCasa([]);
  assert.equal(plano.casa, '');
  assert.equal(plano.arquivos.length, 0);
});

test('jaNoDrive compara nome e tamanho', () => {
  const itens = [{ nome: 'A001.MP4', tamanho: 100, tipo: 'video' }, { nome: 'Drone', tipo: 'pasta', tamanho: null }];
  assert.equal(jaNoDrive({ nome: 'A001.MP4', tamanho: 100 }, itens), true);
  assert.equal(jaNoDrive({ nome: 'A001.MP4', tamanho: 99 }, itens), false);
  assert.equal(jaNoDrive({ nome: 'Drone', tamanho: null }, itens), false);
});

// ------------------------------------------------------------ transferências
test('nomeWindows troca caracteres proibidos e trata o fim e os reservados', () => {
  assert.equal(nomeWindows('Casa: Vilas'), 'Casa_ Vilas');
  assert.equal(nomeWindows('foto?.jpg'), 'foto_.jpg');
  assert.equal(nomeWindows('a<b>c"d|e*f\\g/h'), 'a_b_c_d_e_f_g_h');
  assert.equal(nomeWindows('Pasta. '), 'Pasta');
  assert.equal(nomeWindows('...'), '_');
  assert.equal(nomeWindows('CON'), '_CON');
  assert.equal(nomeWindows('nul.txt'), '_nul.txt');
  assert.equal(nomeWindows('DJI_0001.MP4'), 'DJI_0001.MP4');
});

test('nomesUnicos numera repetidos antes da extensão, sem diferenciar maiúsculas', () => {
  assert.deepEqual(Array.from(nomesUnicos(['a.mp4', 'A.MP4', 'a.mp4', 'b'])), ['a.mp4', 'A (2).MP4', 'a (3).mp4', 'b']);
  assert.deepEqual(Array.from(nomesUnicos(['x:y', 'x?y'])), ['x_y', 'x_y (2)']);
});

test('planoRetomada: só pula com o mesmo tamanho; arquivo diferente no disco nunca é completado', () => {
  assert.deepEqual({ ...planoRetomada(null, 500) }, { acao: 'do_zero', inicio: 0 });
  assert.deepEqual({ ...planoRetomada(500, 500) }, { acao: 'pular', inicio: 500 });
  assert.deepEqual({ ...planoRetomada(200, 500) }, { acao: 'do_zero', inicio: 0 });
  assert.deepEqual({ ...planoRetomada(0, 500) }, { acao: 'do_zero', inicio: 0 });
  assert.deepEqual({ ...planoRetomada(900, 500) }, { acao: 'do_zero', inicio: 0 });
  assert.deepEqual({ ...planoRetomada(0, 0) }, { acao: 'pular', inicio: 0 });
  assert.deepEqual({ ...planoRetomada(500, null) }, { acao: 'do_zero', inicio: 0 });
});

test('deveRepetir: conta Google desconectada e erros finais não insistem', () => {
  const rede = new Error('rede');
  assert.equal(deveRepetir(rede, 1), true);
  assert.equal(deveRepetir(rede, 5), true);
  assert.equal(deveRepetir(rede, 6), false);
  assert.equal(deveRepetir(Object.assign(new Error('x'), { codigo: 'google_editor' }), 1), false);
  assert.equal(deveRepetir(Object.assign(new Error('x'), { final: true }), 1), false);
});

test('inicioDoRange lê o Range do Google', () => {
  assert.equal(inicioDoRange('bytes=0-999'), 1000);
  assert.equal(inicioDoRange(null), 0);
  assert.equal(inicioDoRange('lixo'), 0);
});

test('tokenValido exige mais de 5 minutos', () => {
  const agora = Date.parse('2026-11-23T12:00:00Z');
  assert.equal(tokenValido({ token: 't', expira_em: '2026-11-23T12:06:00Z' }, agora), true);
  assert.equal(tokenValido({ token: 't', expira_em: '2026-11-23T12:04:00Z' }, agora), false);
  assert.equal(tokenValido(null, agora), false);
});

test('esperaTentativa dobra a cada tentativa', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(esperaTentativa), [1000, 2000, 4000, 8000, 16000]);
});

test('ehNativoGoogle', () => {
  assert.equal(ehNativoGoogle('application/vnd.google-apps.document'), true);
  assert.equal(ehNativoGoogle('application/vnd.google-apps.folder'), false);
  assert.equal(ehNativoGoogle('video/mp4'), false);
});

test('podeExcluirVersao: editor e dono excluem qualquer versão, a qualquer momento', () => {
  assert.equal(podeExcluirVersao('editor', 'para_revisar', 2, 2), true);
  assert.equal(podeExcluirVersao('editor', 'para_revisar', 1, 2), true);
  assert.equal(podeExcluirVersao('editor', 'ajustes', 2, 2), true);
  assert.equal(podeExcluirVersao('editor', 'aprovado', 2, 2), true);
  assert.equal(podeExcluirVersao('dono', 'aprovado', 1, 2), true);
  assert.equal(podeExcluirVersao('dono', 'para_revisar', 2, 2), true);
  assert.equal(podeExcluirVersao(null, 'para_revisar', 2, 2), false);
});

test('linhasSubida: caminho dentro da casa, ordenado, com o estado de cada arquivo', () => {
  const linhas = linhasSubida([
    { pasta: '02 Audio', nome: 'trilha.wav', tamanho: 10, estado: 'subiu' },
    { pasta: '', nome: 'capa.jpg', tamanho: 5, estado: 'pulado' },
    { pasta: '01 Brutas/Drone', nome: 'DJI_0002.MP4', tamanho: 30, estado: 'falhou' },
    { pasta: '01 Brutas/Drone', nome: 'DJI_0001.MP4', tamanho: 20 },
  ]);
  assert.deepEqual(Array.from(linhas, l => l.rotulo), ['01 Brutas/Drone/DJI_0001.MP4', '01 Brutas/Drone/DJI_0002.MP4', '02 Audio/trilha.wav', 'capa.jpg']);
  assert.deepEqual(Array.from(linhas, l => l.estado), ['pendente', 'falhou', 'subiu', 'pulado']); // sem estado = não foi enviado (ex.: parou antes)
  assert.equal(linhas[0].tamanho, 20);
});

// ------------------------------------------------------------ painel de transferências
test('amostrar guarda só os últimos 5 s e recomeça se o progresso voltar', () => {
  let a = [];
  a = amostrar(a, 0, 0); a = amostrar(a, 100, 10); // menos de 250 ms: ignora
  assert.equal(a.length, 1);
  a = amostrar(a, 1000, 100); a = amostrar(a, 3000, 300);
  assert.deepEqual(Array.from(a, x => x.t), [0, 1000, 3000]);
  a = amostrar(a, 6500, 700); // mais de 5 s: as antigas saem
  assert.deepEqual(Array.from(a, x => x.t), [3000, 6500]);
  a = amostrar(a, 7000, 50); // tentou de novo do começo
  assert.deepEqual(Array.from(a, x => x.b), [50]);
});

test('velocidade em bytes por segundo na janela', () => {
  assert.equal(velocidade([{ t: 0, b: 0 }, { t: 2000, b: 2_000_000 }]), 1_000_000);
  assert.equal(velocidade([{ t: 0, b: 0 }]), 0);
  assert.equal(velocidade([]), 0);
});

test('tempoLegivel', () => {
  assert.equal(tempoLegivel(8), '8 s');
  assert.equal(tempoLegivel(0.4), '1 s');
  assert.equal(tempoLegivel(125), '2 min 5 s');
  assert.equal(tempoLegivel(3780), '1 h 3 min');
});

test('textoProgresso como no Cyberduck', () => {
  const mb = 1024 * 1024;
  assert.equal(textoProgresso(17.3 * mb, 67.3 * mb, 6.4 * mb), '17,3 MB de 67,3 MB (25%, 6,4 MB/s, 8 s restantes)');
  assert.equal(textoProgresso(0, 67.3 * mb, 0), '0 B de 67,3 MB (0%)');
  assert.equal(textoProgresso(5, 0, 0), '5 B de 0 B (100%)');
});

test('contrato: mesBahia usa UTC-3 e somarMes vira o ano', () => {
  assert.equal(ctx.mesBahia('2026-12-01T02:00:00Z'), '2026-11');
  assert.equal(ctx.mesBahia('2026-12-01T03:00:00Z'), '2026-12');
  assert.equal(ctx.somarMes('2026-01', -1), '2025-12');
  assert.equal(ctx.somarMes('2026-12', 1), '2027-01');
});

test('contrato: conta aprovados no mês e andamento só no mês atual', () => {
  const ap = (tipo, quando) => ({ tipo, status: 'aprovado', eventos: [{ tipo: 'aprovada', criado_em: quando }] });
  const tarefas = [
    ap('Reels', '2026-11-05T12:00:00Z'), ap('Reels', '2026-11-20T12:00:00Z'), ap('Reels', '2026-10-30T12:00:00Z'),
    ap('Pílula', '2026-11-10T12:00:00Z'),
    { tipo: 'Reels', status: 'em_edicao', eventos: [] }, { tipo: 'Pílula', status: 'a_fazer', eventos: [] },
    { tipo: 'Tour', status: 'aprovado', eventos: [{ tipo: 'aprovada', criado_em: '2026-11-10T12:00:00Z' }] },
  ];
  const nov = ctx.progressoContrato(tarefas, '2026-11', '2026-11');
  assert.deepEqual(JSON.parse(JSON.stringify(nov.map(x => [x.tipo, x.feitos, x.andamento, x.faltam, x.meta]))), [['Reels', 2, 1, 4, 6], ['Pílula', 1, 1, 7, 8]]);
  const out = ctx.progressoContrato(tarefas, '2026-10', '2026-11');
  assert.deepEqual(JSON.parse(JSON.stringify(out.map(x => [x.feitos, x.andamento]))), [[1, 0], [0, 0]]);
});

test('contrato: aprovada sem evento usa atualizada_em', () => {
  assert.equal(ctx.aprovadaEm({ status: 'aprovado', eventos: [], atualizada_em: '2026-11-02T10:00:00Z' }), '2026-11-02T10:00:00Z');
  assert.equal(ctx.aprovadaEm({ status: 'em_edicao', eventos: [] }), null);
});

test('vídeos da casa: agrupa pela pasta (ou nome) e numera por tipo', () => {
  const v = (id, tipo, casa, pasta, quando) => ({ id, tipo, casa_nome: casa, casa_pasta_id: pasta, criada_em: quando });
  const todas = [
    v(1, 'Reels', 'Casa Lia', 'pastaLia123', '2026-11-01'), v(2, 'Pílula', 'Casa Lia', 'pastaLia123', '2026-11-02'),
    v(3, 'Reels', 'Casa Lia', 'pastaLia123', '2026-11-03'), v(4, 'Reels', 'Outra', 'pastaOutra99', '2026-11-01'),
    v(5, 'Pílula', 'Sem Drive', null, '2026-11-01'), v(6, 'Pílula', 'sem  drive', null, '2026-11-05'),
  ];
  assert.deepEqual(Array.from(ctx.videosDaCasa(todas[2], todas), x => x.id), [1, 2, 3]);
  assert.equal(ctx.rotuloVideo(todas[0], todas), 'Reels 1');
  assert.equal(ctx.rotuloVideo(todas[2], todas), 'Reels 2');
  assert.equal(ctx.rotuloVideo(todas[1], todas), 'Pílula');
  assert.equal(ctx.rotuloVideo(todas[3], todas), 'Reels');
  assert.equal(ctx.rotuloVideo(todas[5], todas), 'Pílula 2');
});

test('contrato: mes_contrato escolhido manda (vídeo planejado para o mês seguinte)', () => {
  const tarefas = [
    { tipo: 'Reels', status: 'em_edicao', mes_contrato: '2026-12', eventos: [] },
    { tipo: 'Reels', status: 'a_fazer', eventos: [] },
    { tipo: 'Pílula', status: 'aprovado', mes_contrato: '2026-12', eventos: [{ tipo: 'aprovada', criado_em: '2026-11-29T12:00:00Z' }] },
  ];
  const dez = JSON.parse(JSON.stringify(ctx.progressoContrato(tarefas, '2026-12', '2026-11').map(x => [x.feitos, x.andamento])));
  const nov = JSON.parse(JSON.stringify(ctx.progressoContrato(tarefas, '2026-11', '2026-11').map(x => [x.feitos, x.andamento])));
  assert.deepEqual(dez, [[0, 1], [1, 0]]);
  assert.deepEqual(nov, [[0, 1], [0, 0]]);
  assert.equal(ctx.mesDoVideo({ status: 'a_fazer', eventos: [] }, '2026-11'), '2026-11');
});

test('tarefasDoMes: só as do mês do contrato, sem puxar as atrasadas para o mês atual', () => {
  const t = (id, mes, status) => ({ id, mes_contrato: mes, status, eventos: [] });
  const todas = [t(1, '2026-10', 'aprovado'), t(2, '2026-10', 'em_edicao'), t(3, '2026-11', 'a_fazer'), t(4, '2026-12', 'a_fazer')];
  const ids = (mes) => Array.from(ctx.tarefasDoMes(todas, mes, '2026-11'), x => x.id);
  assert.deepEqual(ids('2026-11'), [3]);
  assert.deepEqual(ids('2026-12'), [4]);
  assert.deepEqual(ids('2026-10'), [1, 2]);
});

test('pendentesAnteriores: não aprovadas de meses passados, sem os ajustes da cliente', () => {
  const t = (id, mes, status, retorno) => ({ id, mes_contrato: mes, status, retorno_cliente: !!retorno, casa_nome: 'c' + id, eventos: [] });
  const todas = [t(1, '2026-10', 'aprovado'), t(2, '2026-11', 'em_edicao'), t(3, '2026-10', 'a_fazer'), t(4, '2026-12', 'a_fazer'), t(5, '2026-11', 'ajustes', true)];
  assert.deepEqual(Array.from(ctx.pendentesAnteriores(todas, '2026-12'), x => x.id), [3, 2]);
  assert.deepEqual(Array.from(ctx.pendentesAnteriores(todas, '2026-10'), x => x.id), []);
});

test('voltou da cliente: não conta no contrato', () => {
  const tarefas = [
    { tipo: 'Pílula', status: 'a_fazer', mes_contrato: '2026-12', retorno_cliente: true, eventos: [] },
    { tipo: 'Pílula', status: 'aprovado', mes_contrato: '2026-12', retorno_cliente: true, eventos: [{ tipo: 'aprovada', criado_em: '2026-12-05T12:00:00Z' }] },
    { tipo: 'Pílula', status: 'em_edicao', mes_contrato: '2026-12', eventos: [] },
  ];
  const dez = JSON.parse(JSON.stringify(ctx.progressoContrato(tarefas, '2026-12', '2026-12').map(x => [x.feitos, x.andamento])));
  assert.deepEqual(dez, [[0, 0], [0, 1]]);
});

test('voltou da cliente: rótulo e numeração da casa', () => {
  const v = (id, tipo, extra = {}) => ({ id, tipo, casa_nome: 'Casa 110', casa_pasta_id: 'pasta110abc', criada_em: '2026-11-0' + id, ...extra });
  const todas = [v(1, 'Pílula'), v(2, 'Pílula'), v(3, 'Pílula', { retorno_cliente: true, origem_id: 1 }), v(4, 'Reels', { retorno_cliente: true })];
  assert.equal(ctx.rotuloVideo(todas[1], todas), 'Pílula 2');
  assert.equal(ctx.rotuloVideo(todas[2], todas), 'Pílula 1 · ajuste da cliente');
  assert.equal(ctx.rotuloVideo(todas[3], todas), 'Reels · ajuste da cliente');
});

test('voltou da cliente: abertos, do prazo mais perto ao mais longe', () => {
  const todas = [
    { id: 1, retorno_cliente: true, status: 'a_fazer', prazo: '2026-12-10' },
    { id: 2, retorno_cliente: true, status: 'aprovado', prazo: '2026-12-01' },
    { id: 3, retorno_cliente: true, status: 'em_edicao', prazo: '2026-12-08' },
    { id: 4, retorno_cliente: true, status: 'a_fazer', prazo: null },
    { id: 5, status: 'a_fazer', prazo: '2026-12-02' },
  ];
  assert.deepEqual(Array.from(ctx.retornosAbertos(todas), x => x.id), [3, 1, 4]);
});

test('aprovadosTotal: Reels e Pílulas aprovados em todos os meses, sem os ajustes da cliente', () => {
  const t = (tipo, status, extra = {}) => ({ tipo, status, ...extra });
  const todas = [
    t('Reels', 'aprovado', { mes_contrato: '2026-11' }), t('Reels', 'aprovado', { mes_contrato: '2026-12' }), t('Reels', 'em_edicao'),
    t('Pílula', 'aprovado', { mes_contrato: '2026-10' }), t('Pílula', 'aprovado', { retorno_cliente: true }), t('Tour', 'aprovado'),
  ];
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.aprovadosTotal(todas))), [{ tipo: 'Reels', nome: 'Reels', total: 2 }, { tipo: 'Pílula', nome: 'Pílulas', total: 1 }]);
});

test('lerCopiaBH: lê a linha #edicao-daime do texto copiado no BH', () => {
  const texto = 'Para a Edição Daime: abra…\nCasa: Casa 11 · Lia\nPedido: a\nVídeo: https://pub-x.r2.dev/uploads/2.mp4\n#edicao-daime '
    + JSON.stringify({ v: 1, casa: ' Casa 11 · Lia ', pedido: 'Mostrar a piscina\nTirar a música', video: 'https://pub-x.r2.dev/uploads/2.mp4', nome: 'Casa 11 · Lia V2.mp4' });
  assert.deepEqual({ ...lerCopiaBH(texto) }, { casa: 'Casa 11 · Lia', pedido: 'Mostrar a piscina\nTirar a música', video: 'https://pub-x.r2.dev/uploads/2.mp4', nome: 'Casa 11 · Lia V2.mp4' });
});

test('lerCopiaBH: texto qualquer, JSON quebrado, versão errada ou vídeo sem https', () => {
  assert.equal(lerCopiaBH('09 Casa 11 Lia'), null);
  assert.equal(lerCopiaBH('#edicao-daime {quebrado'), null);
  assert.equal(lerCopiaBH('#edicao-daime ' + JSON.stringify({ v: 2, casa: 'x' })), null);
  const d = lerCopiaBH('#edicao-daime ' + JSON.stringify({ v: 1, casa: 'x', pedido: 'y', video: 'javascript:alert(1)' }));
  assert.equal(d.video, '');
  assert.equal(d.nome, '');
  assert.equal(lerCopiaBH('#edicao-daime ' + JSON.stringify({ v: 1, casa: 'x', video: 'https://pub-x.r2.dev/uploads/a%20b.mp4' })).nome, 'a b.mp4');
});
