const config = require('./config');
const db = require('./db');
const orders = require('./orders');
const skells = require('./skells');
const { BASES, COMPONENTES, PROPS } = require('./converter/gta');
const { ErroConversao } = require('./converter');
const componentes = { ...COMPONENTES, ...PROPS };

function painel() {
  return {
    usuario: config.usuario,
    limites: config.conversao,
    componentes,
    bases: BASES,
    skells: db.skellsDoUsuario(db.conta).map(({ user_id, ...s }) => ({ ...s, slots: db.slotsUsados(s.id) })),
    pedidos: db.pedidosDoUsuario().map(orders.apresentar),
  };
}

function validarSlot(dado) {
  const n = Number(dado);
  if (!Number.isInteger(n) || n < 0 || n > 999) throw new ErroConversao('Escolha um slot entre 0 e 999.');
  return n;
}

async function cadastrar(campos, arquivos) {
  const nome = campos.nome?.trim();
  const base = campos.base;
  if (!nome || !/^[A-Za-z0-9_-]{2,32}$/.test(nome)) throw new ErroConversao('Use de 2 a 32 letras, números, _ ou - no nome do SKELL.');
  if (!Object.hasOwn(BASES, base)) throw new ErroConversao('Selecione o tipo de base.');
  const escala = skells.lerNumero(campos.escala, 1);
  const moveZ = skells.lerNumero(campos.moveZ, 0);
  const rotacao = skells.lerNumero(campos.rotacao, 0);
  if (!(escala > 0 && escala < 100)) throw new ErroConversao('A escala deve ser maior que 0 e menor que 100.');
  if (!Number.isFinite(moveZ) || Math.abs(moveZ) > 10) throw new ErroConversao('O Move Z deve estar entre -10 e 10.');
  if (!Number.isFinite(rotacao)) throw new ErroConversao('Informe a rotação em graus.');
  const slotInicial = validarSlot(campos.slot || 0);

  if (campos.tipo === 'pacote' && !arquivos.length) throw new ErroConversao('Envie o pacote do SKELL com .yft e .ymt.');
  if (arquivos.length && BASES[base].modelo) throw new ErroConversao('Para enviar um pacote selecione uma base addon.');
  const pacote = arquivos.length ? await skells.analisarPacote(arquivos) : null;
  const modelo = pacote?.modelo || BASES[base].modelo || campos.modelo?.trim().toLowerCase();
  if (!modelo || !/^[a-z0-9_-]{2,64}$/.test(modelo)) {
    throw new ErroConversao('Use letras, números, _ ou - no nome do modelo. Exemplo: foxy_ped.');
  }
  const meus = db.skellsDoUsuario(db.conta);
  if (meus.length >= config.conversao.maxSkellsPorUsuario) throw new ErroConversao('Você já atingiu o limite de SKELLs.');
  if (meus.some((s) => s.nome.toLowerCase() === nome.toLowerCase())) throw new ErroConversao('Já existe um SKELL com esse nome.');

  const s = db.criarSkell({
    userId: db.conta, nome, modelo, base, escala, moveZ, rotacao, slotInicial, temArquivos: Boolean(pacote),
  });
  try {
    if (pacote) skells.salvar(s.id, pacote);
  } catch (e) {
    db.removerSkell(s.id);
    skells.remover(s.id);
    throw e;
  }
  return { id: s.id, avisos: pacote?.avisos || [], pesos: pacote?.origemPesos || [] };
}

function alterarSkell(id, slot) {
  const s = orders.obterSkell(id);
  if (db.pedidosAtivosDoSkell(s.id)) throw new ErroConversao('Este SKELL tem pedidos em aberto. Confirme ou cancele as prévias e aguarde o fim da conversão.');
  if (slot) {
    if (!Object.hasOwn(componentes, slot.comp)) throw new ErroConversao('Componente inválido.');
    db.salvarSlots(s.id, { [slot.comp]: validarSlot(slot.proximo) });
  } else {
    db.removerSkell(s.id);
    skells.remover(s.id);
  }
}

module.exports = { painel, cadastrar, alterarSkell };
