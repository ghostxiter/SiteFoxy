'use strict';

const $ = (seletor, pai = document) => pai.querySelector(seletor);
const $$ = (seletor, pai = document) => [...pai.querySelectorAll(seletor)];
const icones = {
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  lock: 'M5 10H19Q21 10 21 12V19Q21 21 19 21H5Q3 21 3 19V12Q3 10 5 10M7 10V7a5 5 0 0 1 10 0v3M12 15v2',
  eye: 'M2 12Q12 -4 22 12Q12 28 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hidden: 'M3 3l18 18 M10 4.8Q17 3 22 12Q21 14 19.5 15.5 M6.5 6.5Q4 8 2 12Q8 22 17 17M10 10a3 3 0 0 0 4 4',
  fingerprint: 'M3 11a9 9 0 0 1 18 0v2m-18 2v1m3 3c1-3 1-5 1-8a5 5 0 0 1 10 0v2M12 11c0 5-1 8-2.1 10M16.8 16c-.3 2-.7 4-1.3 5.5M20.7 17c-.1 1-.3 1.8-.6 2.6',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  x: 'M6 6l12 12M6 18 18 6',
  logout: 'M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5M9 12h12m-5-5 5 5-5 5',
  layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  history: 'M3 5v5h5M3 10a9 9 0 1 1 1.5 7M12 7v5l3 2',
  box: 'm12 2 9 5v10l-9 5-9-5V7zm0 10L3 7m9 5 9-5m-9 5v10M7.5 4.5l9 5',
  plus: 'M12 5v14M5 12h14',
  cloud: 'M6 17a5 5 0 0 1-.5-9.8 7 7 0 0 1 13.3 2.1A4 4 0 0 1 19 17M12 21v-10m-4 4 4-4 4 4',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h4',
  zip: 'M4 4h16a1 1 0 0 1 1 1v3H3V5a1 1 0 0 1 1-1ZM5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  trash: 'M3 6h18m-12 0V3h6v3M5 6l1 14q0 1 1 1h10q1 0 1-1l1-14m-9 4v7m4-7v7',
  settings: 'M4 7h7m6 0h3M4 17h3m6 0h7M17 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M13 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  chevron: 'm9 6 6 6-6 6',
  check: 'm5 12 4 4L20 5',
  back: 'M20 12H4m7 7-7-7 7-7',
};
const svg = (nome) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icones[nome]}"/></svg>`;
$$('[data-icone]').forEach((el) => { el.innerHTML = svg(el.dataset.icone); });
const esc = (str) => String(str ?? '').replace(/[&<>"']/g, (letra) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[letra]);
const tamanho = (n) => n < 1048576 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
const data = (ms) => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const formatos = {
  sims: ['Closet V1', 'Um look completo por vez.'],
  sims_v1s: ['Closet V1 sem cabelo', 'Look completo, sem o cabelo.'],
  sims_v2: ['Closet V2', 'Roupas juntas, cabelo e acessórios separados.'],
  sims_v3: ['Closet V3', 'Partes de cima, de baixo e calçados separados.'],
  sims_acc: ['Acessórios + Cabelos', 'Somente acessórios e cabelos.'],
  roupas: ['Roupas', 'Usa os próximos slots livres.'],
  replace: ['Replace', 'Mantém a numeração original das peças.'],
  ped: ['Ped completo', 'Renomeia o ped e gera os arquivos do FiveM.'],
};
const estados = {
  orcamento: 'A confirmar', fila: 'Na fila', processando: 'Convertendo', concluido: 'Concluído',
  erro: 'Falha', expirado: 'Expirado', cancelado: 'Cancelado',
};
const emAndamento = (p) => ['fila', 'processando'].includes(p.status);
const tituloFormato = (p) => formatos[p.formato]?.[0] || p.formato;
const opcoes = (lista, atual) => lista.map(([valor, nome]) =>
  `<option value="${esc(valor)}" ${String(atual) === String(valor) ? 'selected' : ''}>${esc(nome)}</option>`).join('');
const estado = (p) => `<span class="estado ${esc(p.status)}">${esc(estados[p.status] || p.status)}</span>`;
const modal = $('#modal');
const janela = $('#janela');
const main = $('#conteudo');
const login = $('#entrar');
let painel, skellAtual, pedidoAberto, timer, busca = '', filtro = '', pagina = 0;
$('#ano').textContent = new Date().getFullYear();

function avisar(mensagem) {
  if (modal.open) {
    let aviso = $('.erro', janela);
    if (!aviso) {
      aviso = document.createElement('p');
      aviso.className = 'erro';
      aviso.setAttribute('role', 'alert');
      janela.append(aviso);
    }
    aviso.textContent = mensagem;
    aviso.scrollIntoView({ block: 'nearest' });
    return;
  }
  const aviso = $('#aviso');
  aviso.textContent = mensagem;
  aviso.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { aviso.hidden = true; }, 4800);
}

function exibirLogin() {
  painel = null;
  busca = filtro = '';
  pagina = 0;
  pedidoAberto = null;
  modal.close();
  login.reset();
  $('#senha').type = 'password';
  $('#mostrar').innerHTML = svg('eye');
  $('#mostrar').setAttribute('aria-label', 'Mostrar senha');
  $('#sistema').hidden = true;
  $('#acesso').hidden = false;
  main.replaceChildren();
  janela.replaceChildren();
  $('#usuario').textContent = '';
  if (location.hash) history.replaceState(null, '', '/');
}

async function api(caminho, metodo = 'GET', dados) {
  const headers = { 'X-Foxy': '1' };
  let body = dados;
  if (dados && !(dados instanceof FormData)) {
    body = JSON.stringify(dados);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch('/api/' + caminho, { method: metodo, headers, body })
    .catch(() => { throw new Error('Sem conexão. Verifique se o site está em execução.'); });
  const r = await res.json();
  if (!res.ok) {
    if (res.status === 401 && caminho !== 'login') exibirLogin();
    throw new Error(r.erro);
  }
  return r;
}

function abrir(html, id = null) {
  pedidoAberto = id;
  janela.innerHTML = html;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
modal.addEventListener('close', () => { pedidoAberto = null; });
modal.addEventListener('click', (e) => {
  if (e.target === modal) {
    const b = modal.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) modal.close();
  }
});

async function atualizar() {
  painel = await api('painel');
  $('#usuario').textContent = painel.usuario;
  if (!painel.skells.some((s) => s.id === skellAtual)) skellAtual = painel.skells[0]?.id;
}

async function iniciar() {
  await atualizar();
  $('#acesso').hidden = true;
  $('#sistema').hidden = false;
  render();
}

$('#mostrar').onclick = () => {
  const mostrar = $('#senha').type === 'password';
  $('#senha').type = mostrar ? 'text' : 'password';
  $('#mostrar').innerHTML = svg(mostrar ? 'hidden' : 'eye');
  $('#mostrar').setAttribute('aria-label', mostrar ? 'Ocultar senha' : 'Mostrar senha');
};
$('#sair').onclick = async () => {
  try {
    await api('sair', 'POST');
    exibirLogin();
    $('#entrar input').focus();
  } catch (erro) { avisar(erro.message); }
};

function formulario(form, enviando, enviar) {
  form.onsubmit = async (e) => {
    e.preventDefault();
    const botao = $('button[type=submit]', form);
    const texto = botao.innerHTML;
    const erro = $('.erro', form);
    erro.textContent = '';
    botao.disabled = true;
    botao.innerHTML = `<span class="spinner"></span>${enviando}`;
    try {
      await enviar(new FormData(form));
    } catch (e) {
      if (form.isConnected && !form.closest('[hidden],dialog:not([open])')) erro.textContent = e.message;
      else avisar(e.message);
    } finally {
      botao.disabled = false;
      botao.innerHTML = texto;
    }
  };
}

formulario(login, 'Entrando…', async (dados) => {
  await api('login', 'POST', { usuario: dados.get('usuario').trim(), senha: dados.get('senha'), lembrar: dados.has('lembrar') });
  login.reset();
  await iniciar();
});

function render() {
  if (!painel) return;
  const aba = ['#skells', '#historico'].includes(location.hash) ? location.hash : '#converter';
  $$('nav a').forEach((a) => {
    if (a.hash === aba) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (aba === '#skells') listaSkells();
  else if (aba === '#historico') historico();
  else conversor();
}

window.addEventListener('hashchange', () => {
  modal.close();
  render();
  window.scrollTo(0, 0);
});

function topo(titulo, texto, acao = '') {
  return `<div class="topo"><div><h1>${titulo}</h1><p>${texto}</p></div>${acao}</div>`;
}
const btnSkell = `<button type="button" class="principal" data-acao="novo">${svg('plus')}Cadastrar SKELL</button>`;
const vazio = (icone, titulo, texto, acao = '') => `<div class="vazio"><div class="emblema">${svg(icone)}</div>
  <h2>${titulo}</h2><p>${texto}</p>${acao}</div>`;

function areaEnvio(skell = false) {
  return `<div class="envio">
    <label class="soltar">
      <input type="file" multiple aria-label="Selecionar arquivos" accept=".zip,.rar,.7z,${skell ? '.yft,.ymt,.meta,.ydd,.mesh,.skel' : '.obj,.mtl,.dae,.png,.jpg,.jpeg,.ydd,.ytd,.yld,.yft,.ymt,.meta'}">
      ${svg('cloud')}
      <strong>Arraste os arquivos ou <span>selecione aqui</span></strong>
      <small>ZIP, RAR, 7Z ou arquivos soltos · até ${painel.limites.tamanhoMaximoUploadMB} MB</small>
    </label>
    <div class="arquivos"></div></div>`;
}

function arquivosLocais(form) {
  const zona = $('.soltar', form);
  const entrada = $('input', zona);
  const lista = $('.arquivos', form);
  let anexos = [];
  function mostrar() {
    lista.innerHTML = anexos.map((f, i) => `<div>${svg('file')}<span>${esc(f.name)}</span>
      <small>${tamanho(f.size)}</small><button type="button" class="icone" aria-label="Remover arquivo ${esc(f.name)}" data-indice="${i}">${svg('x')}</button></div>`).join('');
    $$('button', lista).forEach((btn) => { btn.onclick = () => { anexos.splice(+btn.dataset.indice, 1); mostrar(); }; });
  }
  function adicionar(novos) {
    const todos = [...anexos];
    for (const f of novos) {
      if (!todos.some((a) => a.name === f.name && a.size === f.size && a.lastModified === f.lastModified)) todos.push(f);
    }
    if (todos.length > 150 || todos.reduce((s, f) => s + f.size, 0) > painel.limites.tamanhoMaximoUploadMB * 1048576) {
      return avisar(`Envie até 150 arquivos e ${painel.limites.tamanhoMaximoUploadMB} MB por vez.`);
    }
    $('.erro', form).textContent = '';
    anexos = todos;
    mostrar();
  }
  entrada.onchange = () => { adicionar(entrada.files); entrada.value = ''; };
  zona.ondragover = (e) => { e.preventDefault(); zona.classList.add('arrastando'); };
  zona.ondragleave = () => zona.classList.remove('arrastando');
  zona.ondrop = (e) => { e.preventDefault(); zona.classList.remove('arrastando'); adicionar(e.dataTransfer.files); };
  return (dados) => {
    if (!anexos.length) throw new Error('Selecione os arquivos para enviar.');
    for (const f of anexos) dados.append('arquivos', f);
  };
}

function conversor() {
  main.innerHTML = topo('Nova conversão', 'Prepare sua skin ou roupa para o FiveM.') +
    `<div class="colunas"><section class="card" id="editor"></section>
    <aside><div class="banner card"><div class="tracos"><b></b><b></b><b></b></div>
    <h2>Foxy<br><span>Auto Converter</span></h2></div>
    <section class="card recentes"><div class="entre"><h2>Pedidos recentes</h2><a class="link" href="#historico">Ver todos ${svg('arrow')}</a></div>
    <div id="recentes"></div></section></aside></div>`;
  recentes();
  if (!painel.skells.length) {
    $('#editor').innerHTML = vazio('box', 'Cadastre seu primeiro SKELL', 'O SKELL é a base usada para encaixar sua skin ou organizar as roupas do GTA.', btnSkell);
    return;
  }
  $('#editor').innerHTML = `<form id="converter">
    <div class="entre"><h2>Arquivos da skin</h2><button class="link" type="button" data-acao="novo">${svg('plus')} Novo SKELL</button></div>
    ${areaEnvio()}<p id="instrucao" class="instrucao"></p>
    <div class="grade">
      <label class="campo">SKELL<select name="skellId"></select></label>
      <label class="campo">Formato<select name="formato"></select></label>
      <label class="campo sims"><span>Nome do ped <small>(opcional)</small></span><input name="nomePed" maxlength="40" placeholder="Nome do arquivo"></label>
      <label class="campo sims">Saída<select name="streamado"><option value="sim">Streamado</option><option value="nao">Não streamado</option></select></label>
    </div>
    <label class="check sims"><input name="openFormats" type="checkbox" value="sim">Incluir OpenFormats (.odd)</label>
    <div class="erro" role="alert"></div>
    <button class="principal" type="submit">Analisar arquivos ${svg('arrow')}</button>
  </form>`;
  const form = $('#converter');
  const anexar = arquivosLocais(form);
  const { formato, skellId } = form.elements;
  formato.onchange = () => {
    const sims = formato.value.startsWith('sims');
    $$('.sims', form).forEach((campo) => {
      campo.hidden = !sims;
      $('select, input', campo).disabled = !sims;
    });
    const formatosAceitos = sims ? 'Use .obj com texturas .png ou .jpg.' :
      formato.value === 'ped' ? 'Inclua o .yft e o .ymt do ped.' : 'Use peças .ydd e texturas .ytd.';
    $('#instrucao').textContent = formatosAceitos + ' ' + formatos[formato.value][1];
  };
  skellId.onchange = () => {
    skellAtual = Number(skellId.value);
    const s = painel.skells.find((item) => item.id === skellAtual);
    const grupos = Object.entries(formatos).filter(([k]) => k !== 'ped' || !painel.bases[s.base]?.modelo).map(([k, f]) => [k, f[0]]);
    const grupo = (nome, itens) => `<optgroup label="${nome}">${opcoes(itens, formato.value)}</optgroup>`;
    formato.innerHTML = (s.tem_arquivos ? grupo('The Sims', grupos.filter(([k]) => k.startsWith('sims'))) : '') +
      grupo('GTA V', grupos.filter(([k]) => !k.startsWith('sims')));
    formato.onchange();
  };
  selecionarBase();
  formulario(form, 'Enviando e analisando…', async (dados) => {
    anexar(dados);
    const p = await api('pedidos', 'POST', dados);
    await atualizar();
    if (form.isConnected) { render(); detalhes(p); }
    else avisar('Prévia disponível no histórico.');
  });
}

function selecionarBase() {
  const seletor = $('#converter select[name=skellId]');
  if (!seletor) return render();
  seletor.innerHTML = opcoes(painel.skells.map((s) => [s.id, s.nome]), skellAtual);
  seletor.onchange();
}

function listaSkells() {
  const { skells, limites } = painel;
  main.innerHTML = topo('Meus SKELLs', `${skells.length} de ${limites.maxSkellsPorUsuario} bases cadastradas`, btnSkell) +
    (skells.length ? `<div class="bases">${skells.map((s) => `<section class="card">
      <div class="linha"><div class="item-icone">${svg('box')}</div>
        <div><h2>${esc(s.nome)}</h2><p>${esc(painel.bases[s.base]?.nome)}</p></div>
        <button class="icone" data-acao="remover" data-id="${s.id}" title="Remover SKELL" aria-label="Remover ${esc(s.nome)}">${svg('trash')}</button>
      </div>
      <div class="info">
        <span>Modelo<strong>${esc(s.modelo)}${s.tem_arquivos ? '.yft' : ''}</strong></span>
        ${s.tem_arquivos ? `<span>Escala<strong>${s.escala}</strong></span><span>Move Z<strong>${s.move_z}</strong></span><span>Rotação<strong>${s.rotacao}°</strong></span>`
          : `<span>Slot inicial<strong>${s.slot_inicial}</strong></span>`}
      </div>
      <div class="entre"><button class="link" data-acao="slot" data-id="${s.id}">${svg('settings')} Ajustar slots</button>
      <button class="secundario" data-acao="usar" data-id="${s.id}">Usar SKELL ${svg('arrow')}</button></div>
    </section>`).join('')}</div>` : `<div class="card">${vazio('box','Nenhum SKELL cadastrado','Cadastre uma base para começar a converter.')}</div>`);
}

function novoSkell() {
  if (painel.skells.length >= painel.limites.maxSkellsPorUsuario) return avisar('Limite de SKELLs atingido.');
  abrir(`<h2 id="titulo-modal">Cadastrar SKELL</h2>
    <form id="cadastro">
      <div class="grade">
        <label class="campo">Nome do SKELL<input name="nome" required minlength="2" maxlength="32" pattern="[A-Za-z0-9_\\-]{2,32}" placeholder="Ex. Fofuxo"></label>
        <label class="campo">Cadastro<select name="tipo"><option value="pacote">Com arquivos</option><option value="manual">Manual · GTA V</option></select></label>
        <label class="campo">Tipo de base<select name="base"></select></label>
        <label class="campo">Primeiro slot<input name="slot" type="number" placeholder="0" min="0" max="999"></label>
        <label class="campo inteira" id="modelo">Modelo do ped (spawn)<input name="modelo" placeholder="Ex. foxy_ped" maxlength="40"></label>
      </div>
      <div id="pacote">
        <p class="instrucao">Inclua .yft e .ymt. O peds.meta e os arquivos de pesos são opcionais.</p>
        ${areaEnvio(true)}
        <div class="grade tres">
          <label class="campo">Escala<input name="escala" placeholder="1"></label>
          <label class="campo">Move Z<input name="moveZ" placeholder="0"></label>
          <label class="campo">Rotação (°)<input name="rotacao" placeholder="0"></label>
        </div>
      </div>
      <div class="erro" role="alert"></div>
      <button type="submit" class="principal">Cadastrar SKELL ${svg('plus')}</button>
    </form>`);
  const form = $('#cadastro');
  const { tipo, base, modelo } = form.elements;
  const anexar = arquivosLocais(form);
  base.onchange = () => {
    const ativo = tipo.value === 'manual' && !painel.bases[base.value].modelo;
    $('#modelo').hidden = modelo.disabled = !ativo;
    modelo.required = ativo;
  };
  tipo.onchange = () => {
    const manual = tipo.value === 'manual';
    $('#pacote').hidden = manual;
    $$('#pacote input').forEach((input) => { input.disabled = manual; });
    const bases = Object.entries(painel.bases).filter(([, b]) => manual || !b.modelo).map(([k, b]) => [k, b.nome]);
    base.innerHTML = opcoes(bases, base.value || 'addon_f');
    base.onchange();
  };
  tipo.onchange();
  formulario(form, 'Cadastrando…', async (dados) => {
    if (tipo.value === 'pacote') anexar(dados);
    const r = await api('skells', 'POST', dados);
    skellAtual = r.id;
    await atualizar();
    selecionarBase();
    abrir(`<h2 id="titulo-modal">SKELL cadastrado</h2>
      <p>${esc(dados.get('nome'))} já pode ser usado nas conversões.</p>
      ${r.pesos.length ? `<p>Pesos importados de ${esc(r.pesos.join(', '))}</p>` : ''}
      ${avisos(r.avisos)}
      <div class="acoes"><button class="secundario" data-acao="fechar">Fechar</button>
      <button class="principal" data-acao="usar" data-id="${r.id}">Usar SKELL ${svg('arrow')}</button></div>`);
  });
}

function configurar(s, excluir) {
  abrir(`<h2 id="titulo-modal">${excluir ? 'Remover SKELL?' : 'Ajustar slots'}</h2>
    <form id="alterar">${excluir ? `<p>O SKELL <strong>${esc(s.nome)}</strong> e seus arquivos serão apagados. Os ZIPs já gerados continuarão disponíveis.</p>`
      : `<p>Escolha o próximo slot livre para as roupas de ${esc(s.nome)}.</p>
        <label class="campo">Componente<select name="comp">${opcoes(Object.entries(painel.componentes).map(([k, c]) => [k, c.nome + ' · ' + k]), 'jbib')}</select></label>
        <label class="campo">Próximo slot<input type="number" required min="0" max="999" name="proximo"></label>
        <small>${esc(s.slots.map((x) => x.comp + ' → ' + x.proximo).join(' · '))}</small>`}
      <div class="erro" role="alert"></div>
      <div class="acoes"><button type="button" class="secundario" data-acao="fechar">Cancelar</button>
      <button type="submit" class="${excluir ? 'perigo' : 'principal'}">${excluir ? 'Remover SKELL' : 'Salvar slot'}</button></div>
    </form>`);
  const form = $('#alterar');
  if (!excluir) {
    const { comp, proximo } = form.elements;
    comp.onchange = () => { proximo.value = s.slots.find((x) => x.comp === comp.value)?.proximo ?? s.slot_inicial; };
    comp.onchange();
  }
  formulario(form, 'Salvando…', async (dados) => {
    if (excluir) await api('skells/' + s.id, 'DELETE');
    else await api(`skells/${s.id}/slot`, 'POST', Object.fromEntries(dados));
    await atualizar();
    modal.close();
    render();
    avisar(excluir ? 'SKELL removido.' : 'Slot atualizado.');
  });
}

function baixar(p, extenso = false) {
  return `<a class="${extenso ? 'principal' : 'icone baixar'}" href="/api/pedidos/${esc(p.id)}/zip" download title="Baixar ZIP" aria-label="Baixar ZIP de ${esc(p.nome)}">
    ${svg('download')}${extenso ? 'Baixar ZIP · ' + tamanho(p.tamanho) : ''}</a>`;
}
function linhaPedido(p, curto = false) {
  return `<div class="pedido"><button type="button" class="abrir" data-acao="pedido" data-id="${esc(p.id)}">
    <span class="item-icone">${svg(p.disponivel ? 'zip' : 'file')}</span>
    <span class="nome"><strong>${esc(p.nome)}</strong><small>${curto ? esc(tituloFormato(p)) : '#' + esc(p.id)}</small></span>
    ${curto ? '' : `<span class="tipo">${esc(tituloFormato(p))}</span><small class="quando">${data(p.criado)}</small>`}
    ${curto && p.disponivel ? '' : estado(p)}
    ${p.disponivel ? '' : svg('chevron')}
  </button>${p.disponivel ? baixar(p) : ''}</div>`;
}
function recentes() {
  if (!$('#recentes')) return;
  const itens = [...painel.pedidos].sort((a,b) => Number(emAndamento(b)) - Number(emAndamento(a))).slice(0, 5);
  $('#recentes').innerHTML = itens.length ? itens.map((p) => linhaPedido(p, true)).join('') : vazio('history','Nenhum pedido','Suas conversões aparecerão aqui.');
}

function historico() {
  main.innerHTML = topo('Histórico', `Revise seus pedidos e baixe os ZIPs. Novos arquivos ficam disponíveis por ${painel.limites.manterResultadosDias} dias.`,
    `<a class="principal" href="#converter">${svg('plus')}Nova conversão</a>`) +
    `<section class="card historico"><div class="filtros">
      <div class="entrada">${svg('search')}<input type="search" aria-label="Buscar" id="busca" placeholder="Buscar nome ou código" value="${esc(busca)}"></div>
      <select id="filtro" aria-label="Status">${opcoes([['','Todos os status'], ...Object.entries(estados)], filtro)}</select></div>
      <div id="pedidos"></div></section>`;
  $('#busca').oninput = (e) => { busca = e.target.value; pagina = 0; listarPedidos(); };
  $('#filtro').onchange = (e) => { filtro = e.target.value; pagina = 0; listarPedidos(); };
  listarPedidos();
}

function listarPedidos() {
  if (!$('#pedidos')) return;
  const itens = painel.pedidos.filter((p) => (!filtro || p.status === filtro) &&
    (p.nome + ' #' + p.id).toLowerCase().includes(busca.toLowerCase().trim()));
  const porPagina = 10;
  const paginas = Math.ceil(itens.length / porPagina);
  pagina = Math.max(0, Math.min(pagina, paginas - 1));
  $('#pedidos').innerHTML = itens.length ? itens.slice(pagina * porPagina, (pagina+1)*porPagina).map((p) => linhaPedido(p)).join('') +
    (paginas > 1 ? `<div class="entre paginar">
      <button data-acao="anterior" class="icone" aria-label="Anterior" ${pagina ? '' : 'disabled'}>${svg('back')}</button>
      <small>Página ${pagina+1} de ${paginas}</small>
      <button data-acao="proxima" class="icone" aria-label="Próxima" ${pagina+1 < paginas ? '' : 'disabled'}>${svg('arrow')}</button></div>` : '')
    : vazio('history','Nenhum pedido encontrado', busca || filtro ? 'Experimente outra busca ou altere o filtro.' : 'Você ainda não fez nenhuma conversão.');
}

function avisos(lista = []) {
  return lista.length ? `<div class="alerta">${esc(lista.join('\n'))}</div>` : '';
}
function progresso(p) {
  const { etapa, feitos, total } = p.progresso || {};
  return `<progress aria-label="Progresso da conversão" ${total ? `value="${feitos}" max="${total}"` : ''}></progress>
    <p>${total ? `${feitos}/${total} · ${esc(etapa)}` : (p.status === 'fila' ? 'Na fila de conversão…' : 'Preparando arquivos…')}</p>`;
}
function detalhes(p) {
  const { skell, avisos: mensagens = [], ignorados, closet, itens } = p.detalhes || {};
  const previa = p.status === 'orcamento';
  const sims = p.formato.startsWith('sims');
  const base = skell || painel.skells.find((s) => s.id === p.skellId)?.nome || 'Removido';
  const lista = closet?.map((c) => `<div><strong>${esc(c.categoria)} · ${esc(c.comp)}</strong>
    ${c.variacoes.map((v) => `<small>${esc(v.drawable)} · ${esc(v.rotulo)} ${esc(v.tipos.join(', '))}</small>`).join('')}</div>`).join('') ||
    itens?.map((x) => `<small>${esc(x.comp)}_${String(x.de).padStart(3, '0')} ${x.para == null ? esc(x.pasta) : '→ ' + x.para}</small>`).join('') || '';
  abrir(`<h2 id="titulo-modal">${previa ? 'Prévia da conversão' : 'Detalhes do pedido'}</h2>
    <div class="entre resumo"><strong>${esc(p.nome)}</strong>${estado(p)}</div>
    <small>#${esc(p.id)} · ${data(p.criado)}</small>
    <div class="info"><span>SKELL<strong>${esc(base)}</strong></span><span>Formato<strong>${esc(tituloFormato(p))}</strong></span>
    <span>${sims ? 'Peças' : 'Conjuntos'}<strong>${p.conjuntos}</strong></span></div>
    ${sims ? `<p>${p.streamado ? 'Streamado' : 'Não streamado'}${p.openFormats ? ' + OpenFormats (.odd)' : ''}</p>` : ''}
    ${lista ? `<details ${previa ? 'open' : ''}><summary>Peças identificadas</summary><div class="pecas">${lista}</div></details>` : ''}
    ${avisos([...mensagens, ...(ignorados ? [`Arquivos ignorados: ${ignorados}.`] : [])])}
    ${previa ? `<p class="prazo">Confirme até ${data(p.expira)}.</p>
      <div class="acoes"><button class="secundario" data-acao="cancelar">Cancelar pedido</button>
      <button class="principal" data-acao="confirmar">Confirmar conversão ${svg('arrow')}</button></div>` : ''}
    ${emAndamento(p) ? `<div id="progresso" aria-live="polite">${progresso(p)}</div>` : ''}
    ${p.erro ? avisos([p.erro]) : ''}
    ${p.disponivel ? `<p class="prazo">${p.ate ? 'Disponível até ' + data(p.ate) + '.' : 'Arquivo salvo no histórico.'}</p>
      <div class="acoes">${baixar(p, true)}</div>` : p.status === 'concluido' ? '<p class="prazo">O ZIP não está mais disponível.</p>' : ''}`, p.id);
}

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-acao]');
  if (!btn || btn.disabled) return;
  const { acao, id } = btn.dataset;
  btn.disabled = true;
  try {
    if (acao === 'fechar') modal.close();
    if (acao === 'novo') novoSkell();
    if (acao === 'usar') {
      skellAtual = Number(id);
      modal.close();
      if ($('#converter')) selecionarBase();
      else location.hash = 'converter';
    }
    if (acao === 'slot' || acao === 'remover') configurar(painel.skells.find((s) => s.id === Number(id)), acao === 'remover');
    if (acao === 'pedido') detalhes(await api('pedidos/' + id));
    if (acao === 'anterior' || acao === 'proxima') {
      pagina += acao === 'anterior' ? -1 : 1;
      listarPedidos();
      window.scrollTo(0,0);
    }
    if (acao === 'confirmar' || acao === 'cancelar') {
      const alvo = pedidoAberto;
      $$('.acoes button', janela).forEach((b) => { b.disabled = true; });
      const p = await api(`pedidos/${alvo}/${acao}`, 'POST');
      if (pedidoAberto === alvo) {
        if (acao === 'cancelar') { modal.close(); avisar('Pedido cancelado.'); }
        else if (modal.open) detalhes(p);
      }
      await atualizar();
      recentes();
      listarPedidos();
      const atual = painel.pedidos.find((x) => x.id === alvo);
      if (pedidoAberto === alvo && modal.open && emAndamento(p) && atual && !emAndamento(atual)) {
        detalhes(await api('pedidos/' + alvo));
      }
    }
  } catch (e) {
    if (btn.isConnected) $$('.acoes button', janela).forEach((b) => { b.disabled = false; });
    avisar(e.message);
  }
  finally { btn.disabled = false; }
});

async function acompanhar() {
  try {
    if (painel && !document.hidden && painel.pedidos.some(emAndamento)) {
      const anteriores = painel.pedidos.filter(emAndamento);
      await atualizar();
      recentes();
      listarPedidos();
      for (const anterior of anteriores) {
        const p = painel.pedidos.find((x) => x.id === anterior.id);
        if (!p) continue;
        if (p.id === pedidoAberto && modal.open) {
          if (emAndamento(p) && $('#progresso')) $('#progresso').innerHTML = progresso(p);
          else detalhes(await api('pedidos/' + p.id));
        } else if (!emAndamento(p)) avisar(`${p.nome} · ${estados[p.status]}`);
      }
    }
  } catch (erro) { avisar(erro.message); }
  finally { setTimeout(acompanhar, 1250); }
}

async function preparar() {
  const status = $('#status');
  try {
    const sessao = await api('sessao');
    status.textContent = 'Sistema online';
    status.classList.add('ok');
    if (sessao.ativa) await iniciar();
  } catch (erro) {
    status.textContent = 'Sem conexão';
    $('.erro', login).textContent = erro.message;
  }
  acompanhar();
}
preparar();
