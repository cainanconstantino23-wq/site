/* Lógica pura do espaço de Edição (sem dados, sem rede). Carregado pelo edicao.html e testado em tests/. */
var ETAPAS = [
  { id: 'a_fazer', nome: 'A fazer', dica: 'Tarefa criada' },
  { id: 'em_edicao', nome: 'Em edição', dica: 'Editando ou fazendo ajustes' },
  { id: 'para_revisar', nome: 'Para revisar', dica: 'Versão enviada' },
  { id: 'aprovado', nome: 'Aprovado', dica: 'Vídeo pronto' }
];

/** Etapa na tela. "Ajustes pedidos" volta para Em edição (o editor está trabalhando de novo). */
function etapaDe(status) {
  return status === 'ajustes' ? 'em_edicao' : status;
}

/** Caminho percorrido pela tarefa, a partir dos eventos em ordem. */
function caminhoTarefa(eventos) {
  var caminho = ['a_fazer'];
  (eventos || []).forEach(function (e) {
    if (e.tipo === 'comecou' || e.tipo === 'ajustes') caminho.push('em_edicao');
    else if (e.tipo === 'versao') caminho.push('para_revisar');
    else if (e.tipo === 'aprovada') caminho.push('aprovado');
    else if (e.tipo === 'status' && e.texto) caminho.push(etapaDe(e.texto));
  });
  return caminho;
}

/** Segundos → "02:14" (ou "1:02:05" acima de uma hora). */
function timecode(seg) {
  if (seg === null || seg === undefined || isNaN(seg)) return '';
  var t = Math.floor(Number(seg));
  var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  var dois = function (n) { return (n < 10 ? '0' : '') + n; };
  return h ? h + ':' + dois(m) + ':' + dois(s) : dois(m) + ':' + dois(s);
}

function semAcento(texto) {
  return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Pasta de entrega da casa: "06 Saída" (com ou sem acento, zero opcional). */
function ehPastaSaida(nome) {
  return /^0?6 saida$/.test(semAcento(nome));
}

function tamanhoLegivel(bytes) {
  if (bytes === null || bytes === undefined || bytes === '') return '';
  var n = Number(bytes), unidades = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0;
  while (n >= 1024 && i < unidades.length - 1) { n /= 1024; i++; }
  var texto = i === 0 ? String(n) : (n >= 100 ? String(Math.round(n)) : n.toFixed(1).replace('.', ','));
  return texto + ' ' + unidades[i];
}

/**
 * Prazo "AAAA-MM-DD" comparado com hoje ("AAAA-MM-DD").
 * dias = quantos dias faltam (negativo = atrasado); urgente = vence hoje, amanhã ou em 2 dias.
 */
function prazoInfo(prazo, hoje) {
  if (!prazo) return null;
  var dm = prazo.slice(8, 10) + '/' + prazo.slice(5, 7);
  var dia = function (s) { return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); };
  var dias = Math.round((dia(prazo) - dia(hoje)) / 86400000);
  var texto = dias < 0 ? 'venceu ' + dm : dias === 0 ? 'vence hoje' : dias === 1 ? 'vence amanhã' : dias === 2 ? 'vence em 2 dias' : 'até ' + dm;
  return { texto: texto, data: dm, dias: dias, atrasado: dias < 0, urgente: dias >= 0 && dias <= 2 };
}

/**
 * "Subir casa": a partir dos arquivos da pasta escolhida no computador (caminho relativo "CASA/01 Brutas/A001.MP4"),
 * devolve o nome da casa, as subpastas a criar (pais antes dos filhos) e os arquivos com a pasta de destino.
 * Ignora ocultos do Mac e de sistema (qualquer parte do caminho começando com ".").
 */
function planoDaCasa(entradas) {
  var casa = '', pastas = {}, arquivos = [], total = 0;
  (entradas || []).forEach(function (e) {
    var partes = String(e.caminho || '').split('/').filter(Boolean);
    if (partes.length < 2) return;
    if (!casa) casa = partes[0];
    if (partes.some(function (p) { return p.charAt(0) === '.'; })) return;
    var dirs = partes.slice(1, -1);
    for (var i = 1; i <= dirs.length; i++) pastas[dirs.slice(0, i).join('/')] = true;
    arquivos.push({ pasta: dirs.join('/'), nome: partes[partes.length - 1], tamanho: Number(e.tamanho) || 0, arquivo: e.arquivo });
    total += Number(e.tamanho) || 0;
  });
  if (!casa && entradas && entradas[0]) casa = String(entradas[0].caminho || '').split('/')[0];
  return { casa: casa, pastas: Object.keys(pastas).sort(), arquivos: arquivos, total: total };
}

/** O arquivo já está no Drive (mesmo nome e tamanho)? */
function jaNoDrive(arquivo, itens) {
  return (itens || []).some(function (i) { return i.tipo !== 'pasta' && i.nome === arquivo.nome && Number(i.tamanho) === Number(arquivo.tamanho); });
}

// ------------------------------------------------------------ transferências (envio e download)

/** Nome aceito pelo Windows: troca os proibidos por "_", tira ponto/espaço do fim, evita nomes reservados. */
function nomeWindows(nome) {
  var n = String(nome || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '');
  if (!n) return '_';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(n)) n = '_' + n;
  return n;
}

/** Nomes do Windows sem repetição na mesma pasta (o Windows não diferencia maiúsculas): "a (2).mp4". */
function nomesUnicos(nomes) {
  var vistos = {};
  return nomes.map(function (original) {
    var n = nomeWindows(original), chave = n.toLowerCase();
    if (!vistos[chave]) { vistos[chave] = 1; return n; }
    var ponto = n.lastIndexOf('.'), base = ponto > 0 ? n.slice(0, ponto) : n, ext = ponto > 0 ? n.slice(ponto) : '';
    var k = vistos[chave], candidato;
    do { k++; candidato = base + ' (' + k + ')' + ext; } while (vistos[candidato.toLowerCase()]);
    vistos[chave] = k; vistos[candidato.toLowerCase()] = 1;
    return candidato;
  });
}

/** O que fazer com um arquivo que talvez já exista no disco (tamanhoLocal null = não existe).
 *  Mesmo tamanho = já baixado. Qualquer outro caso baixa do zero: um arquivo menor no disco pode ser outro
 *  arquivo com o mesmo nome, e completar ele corromperia o vídeo. (Se a internet cair no meio, o download
 *  continua do byte em que parou dentro da mesma sessão, em gravar().) */
function planoRetomada(tamanhoLocal, tamanhoDrive) {
  if (tamanhoDrive != null && tamanhoLocal === tamanhoDrive) return { acao: 'pular', inicio: tamanhoDrive };
  return { acao: 'do_zero', inicio: 0 };
}

/** Vale tentar de novo depois deste erro? Conta Google desconectada e erros finais não insistem. */
function deveRepetir(err, tentativas) {
  if (err && (err.final || err.codigo === 'google_editor')) return false;
  return tentativas <= 5;
}

/** Cabeçalho Range do Google ("bytes=0-999") → próximo byte a enviar. */
function inicioDoRange(cabecalho) {
  var m = /bytes=\d+-(\d+)/.exec(cabecalho || '');
  return m ? Number(m[1]) + 1 : 0;
}

/** Token guardado ainda vale por mais de 5 minutos? */
function tokenValido(guardado, agora) {
  return Boolean(guardado && guardado.token && Date.parse(guardado.expira_em) - agora > 5 * 60000);
}

/** Espera antes da tentativa n (1..5): 1 s, 2 s, 4 s, 8 s, 16 s. */
function esperaTentativa(n) { return 1000 * Math.pow(2, n - 1); }

/** Docs, Planilhas etc. (não são arquivos para baixar). Pasta não conta. */
function ehNativoGoogle(mime) {
  return /^application\/vnd\.google-apps\./.test(mime || '') && mime !== 'application/vnd.google-apps.folder';
}

/** Mesmo critério de excluir_versao no Supabase: dono e editor excluem qualquer versão, a qualquer momento. */
function podeExcluirVersao(papel, status, numero, ultima) {
  return papel === 'dono' || papel === 'editor';
}

/** Lista do que foi para o Drive em "Subir casa": caminho dentro da casa, em ordem, com o estado
 *  ('subiu' | 'pulado' = já estava lá | 'falhou'). */
function linhasSubida(arquivos) {
  return (arquivos || []).map(function (a) {
    return { rotulo: (a.pasta ? a.pasta + '/' : '') + a.nome, tamanho: a.tamanho, estado: a.estado || 'pendente' };
  }).sort(function (x, y) { return x.rotulo.localeCompare(y.rotulo, 'pt', { numeric: true }); });
}

// ------------------------------------------------------------ painel de transferências (velocidade, tempo restante)

/** Guarda {t, b} (ms, bytes) dos últimos 5 s, no máximo uma a cada 250 ms. Se o progresso voltar, recomeça. */
function amostrar(amostras, t, b) {
  var a = amostras || [], ultima = a[a.length - 1];
  if (ultima && b < ultima.b) return [{ t: t, b: b }];
  if (ultima && t - ultima.t < 250) return a;
  return a.concat([{ t: t, b: b }]).filter(function (x) { return x.t >= t - 5000; });
}

/** Bytes por segundo entre a primeira e a última amostra. */
function velocidade(amostras) {
  if (!amostras || amostras.length < 2) return 0;
  var i = amostras[0], f = amostras[amostras.length - 1];
  return f.t > i.t ? (f.b - i.b) / (f.t - i.t) * 1000 : 0;
}

/** Segundos → "8 s", "2 min 5 s", "1 h 3 min". */
function tempoLegivel(seg) {
  var s = Math.max(1, Math.ceil(seg));
  if (s < 60) return s + ' s';
  if (s < 3600) return Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + (s % 60) + ' s' : '');
  return Math.floor(s / 3600) + ' h' + (Math.floor(s % 3600 / 60) ? ' ' + Math.floor(s % 3600 / 60) + ' min' : '');
}

/** "17,3 MB de 67,3 MB (25%, 6,4 MB/s, 8 s restantes)" */
function textoProgresso(feito, total, bps) {
  var pct = total > 0 ? Math.floor(feito / total * 100) : 100;
  var extra = bps > 0 && total > feito ? ', ' + tamanhoLegivel(bps) + '/s, ' + tempoLegivel((total - feito) / bps) + ' restantes' : '';
  return tamanhoLegivel(feito) + ' de ' + tamanhoLegivel(total) + ' (' + pct + '%' + extra + ')';
}

// ------------------------------------------------------------ revisão (comentários, marcas, link do cliente)
/** Comentários originais (resposta_a nulo), cada um com .respostas em ordem de criação. Mantém a ordem da lista. */
function arvoreComentarios(lista) {
  var raiz = [], porId = {};
  (lista || []).forEach(function (c) { if (c.resposta_a == null) { var n = Object.assign({}, c, { respostas: [] }); porId[c.id] = n; raiz.push(n); } });
  (lista || []).forEach(function (c) { if (c.resposta_a != null && porId[c.resposta_a]) porId[c.resposta_a].respostas.push(c); });
  raiz.forEach(function (c) { c.respostas.sort(function (a, b) { return a.criado_em < b.criado_em ? -1 : 1; }); });
  return raiz;
}


/** filtro: 'todos' | 'abertos' | 'resolvidos'; busca no texto e no autor do original e das respostas. */
function filtrarComentarios(arvore, opcoes) {
  var o = opcoes || {}, b = semAcento(o.busca || "").trim();
  return arvore.filter(function (c) {
    if (o.filtro === 'abertos' && c.resolvido) return false;
    if (o.filtro === 'resolvidos' && !c.resolvido) return false;
    if (!b) return true;
    return [c].concat(c.respostas || []).some(function (x) { return semAcento(x.texto || "").indexOf(b) >= 0 || semAcento(x.autor || "").indexOf(b) >= 0; });
  });
}

/** Pontos na linha do tempo do vídeo: [{ tempo, pct, n, abertos }]. Comentários a menos de 1% um do outro viram um ponto só. */
function marcasLinha(comentarios, duracao) {
  if (!(duracao > 0)) return [];
  var marcas = [];
  (comentarios || []).filter(function (c) { return c.resposta_a == null && c.tempo_seg != null; })
    .sort(function (a, b) { return a.tempo_seg - b.tempo_seg; })
    .forEach(function (c) {
      var pct = Math.min(100, Math.round(c.tempo_seg / duracao * 1000) / 10), ultima = marcas[marcas.length - 1];
      if (ultima && pct - ultima.pct < 1) { ultima.n++; if (!c.resolvido) ultima.abertos++; return; }
      marcas.push({ tempo: Number(c.tempo_seg), pct: pct, n: 1, abertos: c.resolvido ? 0 : 1 });
    });
  return marcas;
}

/** Link de revisão do cliente: { ativo, texto }. */
function validadeLink(expiraEm, agora) {
  var ms = new Date(expiraEm) - (agora || new Date());
  if (ms <= 0) return { ativo: false, texto: 'expirado' };
  var dias = Math.floor(ms / 86400000);
  return { ativo: true, texto: dias < 1 ? 'vale por menos de 1 dia' : 'vale por mais ' + dias + (dias === 1 ? ' dia' : ' dias') };
}

// ------------------------------------------------------------ contrato mensal (6 Reels + 8 Pílulas)
var CONTRATO = [{ tipo: 'Reels', nome: 'Reels', meta: 6 }, { tipo: 'Pílula', nome: 'Pílulas', meta: 8 }];

/** "AAAA-MM" de um instante, no horário da Bahia (UTC-3, sem horário de verão). */
function mesBahia(iso) {
  var t = Date.parse(iso);
  return isNaN(t) ? '' : new Date(t - 3 * 3600000).toISOString().slice(0, 7);
}

/** "AAAA-MM" somando n meses. */
function somarMes(mes, n) {
  var total = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + n;
  var m = total % 12 + 1;
  return Math.floor(total / 12) + '-' + (m < 10 ? '0' : '') + m;
}

/** Quando a tarefa foi aprovada: última aprovação nos eventos (ou a última mudança, se não houver evento). */
function aprovadaEm(t) {
  if (t.status !== 'aprovado') return null;
  var ap = (t.eventos || []).filter(function (e) { return e.tipo === 'aprovada'; }).map(function (e) { return e.criado_em; }).sort();
  return ap.length ? ap[ap.length - 1] : t.atualizada_em || null;
}

/** Mês do contrato em que o vídeo conta: o escolhido (mes_contrato); sem ele, o da aprovação ou o mês atual. */
function mesDoVideo(t, mesAtual) {
  if (t.mes_contrato) return t.mes_contrato;
  var ap = aprovadaEm(t);
  return ap ? mesBahia(ap) : mesAtual;
}

/** Progresso do contrato no mês: por tipo, quantos vídeos do mês já aprovados e quantos ainda em andamento. */
function progressoContrato(tarefas, mes, mesAtual) {
  return CONTRATO.map(function (c) {
    var feitos = 0, andamento = 0;
    (tarefas || []).forEach(function (t) {
      if (t.retorno_cliente || t.tipo !== c.tipo || mesDoVideo(t, mesAtual) !== mes) return;
      if (t.status === 'aprovado') feitos++; else andamento++;
    });
    return { tipo: c.tipo, nome: c.nome, meta: c.meta, feitos: feitos, andamento: andamento, faltam: Math.max(0, c.meta - feitos) };
  });
}

/** Total de Reels e Pílulas aprovados em todos os meses (os ajustes da cliente não são vídeos novos e ficam de fora). */
function aprovadosTotal(tarefas) {
  return CONTRATO.map(function (c) {
    var total = (tarefas || []).filter(function (t) { return t.tipo === c.tipo && t.status === 'aprovado' && !t.retorno_cliente; }).length;
    return { tipo: c.tipo, nome: c.nome, total: total };
  });
}

// ------------------------------------------------------------ vídeos da casa (cada vídeo é uma tarefa; a casa junta)
/** Chave da casa: a pasta do Drive, ou o nome quando a tarefa foi criada sem Drive. */
function chaveCasa(t) { return t.casa_pasta_id ? 'p:' + t.casa_pasta_id : 'n:' + semAcento(t.casa_nome); }

/** Vídeos da mesma casa, do mais antigo para o mais novo. */
function videosDaCasa(t, tarefas) {
  var k = chaveCasa(t);
  return (tarefas || []).filter(function (x) { return chaveCasa(x) === k; }).sort(function (a, b) {
    return a.criada_em < b.criada_em ? -1 : a.criada_em > b.criada_em ? 1 : a.id - b.id;
  });
}

/** "Reels", ou "Reels 2" quando a casa tem mais de um vídeo do mesmo tipo. */
function rotuloVideo(t, tarefas) {
  if (t.retorno_cliente) {
    var origem = t.origem_id && (tarefas || []).find(function (x) { return x.id === t.origem_id; });
    return (origem && !origem.retorno_cliente ? rotuloVideo(origem, tarefas) : t.tipo) + ' · ajuste da cliente';
  }
  // os ajustes da cliente não entram na numeração ("Pílula 1", "Pílula 2" são só os vídeos do contrato)
  var mesmos = videosDaCasa(t, tarefas).filter(function (x) { return x.tipo === t.tipo && !x.retorno_cliente; });
  if (mesmos.length < 2) return t.tipo;
  return t.tipo + ' ' + (mesmos.findIndex(function (x) { return x.id === t.id; }) + 1);
}

/** Vídeos que voltaram da cliente para alteração e ainda não foram aprovados, do prazo mais perto ao mais longe. */
function retornosAbertos(tarefas) {
  return (tarefas || []).filter(function (t) { return t.retorno_cliente && t.status !== 'aprovado'; })
    .sort(function (a, b) { var x = a.prazo || '9999', y = b.prazo || '9999'; return x < y ? -1 : x > y ? 1 : a.id - b.id; });
}

/** Tarefas que aparecem na tela quando o contrato mostra `mes`: só as do mês do contrato
 *  (uma tarefa enviada em novembro fica em novembro, mesmo sem aprovação). */
function tarefasDoMes(tarefas, mes, mesAtual) {
  return (tarefas || []).filter(function (t) {
    return mesDoVideo(t, mesAtual) === mes;
  });
}

/** Aviso no mês atual: tarefas de meses passados ainda não aprovadas (não contam no mês atual).
 *  Os ajustes da cliente ficam de fora: já têm a seção deles. */
function pendentesAnteriores(tarefas, mesAtual) {
  return (tarefas || []).filter(function (t) {
    return !t.retorno_cliente && t.status !== 'aprovado' && mesDoVideo(t, mesAtual) < mesAtual;
  }).sort(function (a, b) {
    var x = mesDoVideo(a, mesAtual), y = mesDoVideo(b, mesAtual);
    return x < y ? -1 : x > y ? 1 : chaveCasa(a) < chaveCasa(b) ? -1 : chaveCasa(a) > chaveCasa(b) ? 1 : a.id - b.id;
  });
}

/** Lê o que foi copiado no BH ("Copiar para a Edição"): a última linha "#edicao-daime {json}".
 *  Devolve { casa, pedido, video, nome } ou null se o texto não veio do BH. */
function lerCopiaBH(texto) {
  var m = /^#edicao-daime (\{.*\})\s*$/m.exec(String(texto || ''));
  if (!m) return null;
  var d;
  try { d = JSON.parse(m[1]); } catch (e) { return null; }
  if (!d || d.v !== 1) return null;
  var s = function (x, n) { return typeof x === 'string' ? x.trim().slice(0, n) : ''; };
  var video = s(d.video, 2000);
  if (!/^https:\/\//.test(video)) video = '';
  var nome = s(d.nome, 300);
  if (!nome && video) { try { nome = decodeURIComponent(video.split('?')[0].split('/').pop()); } catch (e) { nome = 'video.mp4'; } }
  return { casa: s(d.casa, 200), pedido: s(d.pedido, 4000), video: video, nome: nome };
}
