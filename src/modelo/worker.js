const { parentPort, workerData } = require('node:worker_threads');
const { extrair, analisar, converter, ErroConversao } = require('../converter');
const { montarPedSims, analisarSkin } = require('./pacote');

// Buffers chegam como Uint8Array depois de passar entre threads.
const buf = (u8) => (u8 ? Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength) : u8);

(async () => {
  try {
    const { tarefa = 'converter', uploads, skellArquivos: sa, ...resto } = workerData;
    const arquivos = await extrair(uploads.map((u) => ({ nome: u.nome, dados: buf(u.dados) })));
    if (!resto.closet) {
      if (tarefa === 'orcamento') {
        const { conjuntos, avisos, ignorados } = analisar(arquivos, resto.formato);
        const itens = conjuntos.map((g) => ({ comp: g.comp, de: g.id, pasta: g.pasta }));
        parentPort.postMessage({ tipo: 'fim', r: {
          partes: itens.length + Number(resto.formato === 'ped'), itens, avisos,
          ignorados: ignorados.length + arquivos.outros.length,
        } });
      } else {
        const r = await converter(arquivos, resto, (feitos, total) =>
          parentPort.postMessage({ tipo: 'progresso', etapa: 'Convertendo conjuntos', feitos, total }));
        parentPort.postMessage({ tipo: 'fim', r: { ...r, resource: resto.resource } });
      }
      return;
    }
    const skellArquivos = { ...sa, yft: buf(sa.yft), ymt: buf(sa.ymt) };

    if (tarefa === 'orcamento') {
      const r = await analisarSkin(arquivos, skellArquivos, resto.skell, resto.closet);
      parentPort.postMessage({ tipo: 'fim', r });
      return;
    }

    const r = await montarPedSims({
      ...resto,
      arquivos,
      skellArquivos,
      progresso: (etapa, feitos, total) => parentPort.postMessage({ tipo: 'progresso', etapa, feitos, total }),
    });
    parentPort.postMessage({
      tipo: 'fim',
      r: {
        zip: r.zip, resource: r.resource, closet: r.closet, avisos: r.avisos,
        pecas: r.pecas, vertices: r.vertices, triangulos: r.triangulos,
      },
    });
  } catch (e) {
    parentPort.postMessage({ tipo: 'erro', amigavel: e instanceof ErroConversao, mensagem: e.message, stack: e.stack });
  }
})();

