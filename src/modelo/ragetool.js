// Chama o tools/bin/rage-tool.exe (CodeWalker.Core) para ler/gerar arquivos do GTA.

const path = require('node:path');
const fs = require('node:fs');
const { execFile } = require('node:child_process');

const EXE = path.join(__dirname, '..', '..', 'tools', 'bin', process.platform === 'win32' ? 'rage-tool.exe' : 'rage-tool');

const disponivel = () => fs.existsSync(EXE);

function rodar(args) {
  if (!disponivel()) {
    return Promise.reject(new Error('rage-tool não encontrado. Compile com: tools\\compilar-rage-tool.bat'));
  }
  return new Promise((resolve, reject) => {
    execFile(EXE, args, { timeout: 600_000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (erro, stdout, stderr) => {
      if (erro) reject(new Error(`rage-tool ${args[0]} falhou: ${(stderr || erro.message).split('\n')[0]}`));
      else resolve(stdout.trim());
    });
  });
}

/** Converte um arquivo binário (.yft/.ydd/.ytd/.ymt) em XML. Retorna o caminho do XML. */
const paraXml = (arquivo, pasta) => rodar(['toxml', arquivo, pasta]);

/** Compila um XML (<nome>.<ext>.xml) para o binário do GTA. */
const deXml = (arquivoXml, saida) => rodar(['fromxml', arquivoXml, saida]);

/** Compila todos os .ydd.xml/.ytd.xml/.ymt.xml de uma pasta e confere se cada arquivo abre. */
const lote = (pasta) => rodar(['lote', pasta]);

/**
 * Gera o .ymt do ped a partir do .ymt do SKELL.
 * @param {Record<number, number>} componentes { componente: quantidade de drawables }
 * @param {boolean} [streamado=true] false = ped empacotado (tudo em <ped>.ydd/.ytd)
 */
/**
 * @param {Record<number, number|number[]>} componentes componente -> nº de drawables, ou a lista com o nº de
 *   texturas de cada drawable (ex.: {8: [5]} = accs_000 com as texturas a…e)
 */
const ymtGerar = (base, componentes, saida, streamado = true) =>
  rodar(['ymt-gerar', base, Object.entries(componentes).map(([c, q]) => (Array.isArray(q) ? `${c}:${q.length}:${q.join('.')}` : `${c}:${q}`)).join(','),
    saida, ...(streamado ? [] : ['empacotado'])]);

module.exports = { paraXml, deXml, lote, ymtGerar, disponivel };
