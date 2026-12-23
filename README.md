# Foxy Auto Converter

Site local em português para criar peds de FiveM com skins do The Sims e converter roupas ou peds do GTA V. O processamento acontece no próprio computador.

## Como abrir

1. Use Windows com Node.js 22.13 ou mais recente.
2. Abra `iniciar.bat`. Ele instala as dependências se necessário e abre [o painel](http://127.0.0.1:3000/). Também é possível executar `npm install` e `npm start` pelo terminal.
3. Entre com o usuário `foxy` e a senha `foxy`. Para encerrar a sessão, clique no ícone à direita do usuário.
4. Mantenha o processo do servidor ativo durante o uso. Ao iniciar pelo terminal, pressione Ctrl+C para desligar. Fechar só a aba mantém a fila em execução.

O conversor do The Sims usa `tools\bin\rage-tool.exe`. Se o executável não estiver presente, instale o [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0) e execute `tools\compilar-rage-tool.bat`.

## Primeiro pedido

1. Em **SKELLs**, use uma base cadastrada ou clique em **Cadastrar SKELL**. Para skins do The Sims, envie o `.yft` e o `.ymt` juntos. Inclua o `peds.meta` e os pesos do corpo (`.mesh` com `.skel` ou `.ydd`) se disponíveis. Ajuste escala, Move Z e rotação conforme o modelo. Por exemplo, `-0,994` é um Move Z válido. Para arquivos já no padrão do GTA, também é possível cadastrar uma base manual.
2. Em **Converter**, arraste o pacote ou selecione arquivos. Para The Sims, use `.obj`, `.mtl` e as texturas `.png` ou `.jpg`. Os `.dae` adicionais são ignorados. Escolha o SKELL, o formato e a saída. O nome do ped é opcional.
3. Clique em **Analisar arquivos**. Confira as peças identificadas e os avisos. A prévia vale 24 horas. Clique em **Confirmar conversão** ou em **Cancelar pedido** para descartar o envio.
4. Acompanhe o progresso no painel. Em **Histórico**, é possível buscar um pedido pelo nome ou pelo código, confirmar uma prévia pendente ou baixar o ZIP completo. Os novos resultados ficam disponíveis por sete dias.

A área **SKELLs** permite alterar o próximo slot de roupa por componente. Remover uma base apaga os arquivos dela. Os ZIPs concluídos continuam disponíveis. Antes de remover uma base, encerre as prévias abertas e aguarde as conversões que usam a base.

## Configuração e arquivos locais

- O site escuta em `127.0.0.1`. Não publique o serviço com a senha padrão. O `.env` é opcional. Use `FOXY_USER`, `FOXY_PASSWORD` e `FOXY_PORT` se precisar mudar o acesso, depois reinicie o servidor. As variáveis antigas do Discord não são necessárias.
- A sessão padrão dura até 12 horas. **Manter conectado** estende a validade para sete dias. Reiniciar o servidor encerra as sessões e retoma os pedidos da fila.
- O limite de envio é de 200 MB no total, com até 150 arquivos por envio. Em `config.json` é possível ajustar o tamanho máximo, os prazos e o limite de SKELLs.
- O site reutiliza `data\bot.sqlite` e as pastas em `data` para preservar os cadastros e resultados de uma instalação com um único proprietário. Os ZIPs anteriores à migração ficam fora da limpeza automática. Copie a pasta `data` inteira com o servidor parado para fazer backup.
- Os registros em `data\logs\site-AAAA-MM-DD.log` são mantidos por 14 dias.

### Closets

**V1:** cada look troca **tudo de uma vez** — tudo no `lowr` (componente 4), acessórios (anel, pulseira…) junto
da roupa; só a cabeça fica separada (`accs`). Um `.obj` com várias peças (ou uma pasta) é um look. **V1 sem cabelo:** igual, mas os cabelos saem do
`.ydd` e da textura.

**Acessórios + Cabelos:** converte só o cabelo (`berd`) e os acessórios (nos mesmos componentes do V2; joias vão
em `feet`, anéis em `hand`). Roupa, corpo e cabeça ficam de fora — o LEIA-ME lista o que não entrou.

| Peça | V2 | V3 |
|---|---|---|
| Roupa (no V2: blusa, calça, sapato… do mesmo look juntos) | `jbib` (11) | — |
| Parte de cima (vestido, jaqueta, blusa, biquíni…) | `jbib` | `jbib` (11) |
| Parte de baixo (calça, saia, shorts, bermuda…) | `jbib` | `lowr` (4) |
| Sapatos | `jbib` | `feet` (6) |
| Meia (`Socks` + `Socks_glass`) | `jbib` | junto da calça/saia do mesmo `.obj` (`lowr`); sem calça, junto do vestido/`Body` desse `.obj` (`jbib`) — nunca no sapato |
| Anéis (`Ring…`, ex.: `RingThirdRight`) — no V1 ficam no look | `hand` (5) | `hand` (5) |
| Pulseiras (`Bracelet…`, ex.: `BraceletRight`) — no V1 ficam no look | `decl` (10) | `decl` (10) |
| Cabeça (`Head`, `Face`, `Facepaint`, `MouthCrease`) — uma só, com uma textura por look; no V1: `accs` | `accs` (8) | `uppr` (3) |
| Cabelo | `berd` (1) | `berd` (1) |
| Acima da cabeça (chapéu, orelhas, laço, tiara, coroa…) | `task` (9) | `task` (9) |
| Boca (chupeta, pirulito…) | `decl` (10) | `decl` (10) |
| Rosto (óculos, máscara…) | `teef` (7) | `teef` (7) |
| Mochila, asas, bolsa transversal/de ombro… | `lowr` (4) | `accs` (8) |
| Objeto na mão (pelúcia, mamadeira…) | `hand` (5) | `hand` (5) |
| Qualquer outro item | `feet` (6) | `uppr` (3) |

Todos os `.ydd` saem com o shader **`ped`** e o parameter set **`ped_default_cutout`** (render bucket cutout: a parte
apagada da textura fica invisível no jogo) e com **o esqueleto inteiro do SKELL** (todos os ossos, com nome, tag e
pai): exportado para `.odd` no OpenIV, cada osso aparece pelo nome (`SKEL_Head`, `SKEL_L_Hand`…) com os pesos, em
vez de "fake_bone_N" — dá para corrigir a movimentação e importar de volta. O modelo leva o **BoneCount** igual ao
corpo do SKELL (104): com 0, o `.odd` saía com `BoneCount 0` e, reimportado no OpenIV, a malha deformava no jogo.

**OpenFormats (`.odd`) pronto:** marque **Incluir OpenFormats (.odd)** no painel para receber também cada `.ydd` em OpenFormats, no mesmo formato do OpenIV e do corpo
do SKELL, na pasta `<ped>_openformats` (fora do resource, não vai para o servidor). `<ped>^jbib_000_u.odd` →
`jbib_000_u.odr` + `jbib_000_u_high.mesh` (vértices com os pesos de cada osso) + `.skel` (o original do SKELL quando
ele trouxe ou gerado do `.yft`) e mapas normal e especular `.otx`/`.dds`. Abra o `.odd` no 3ds Max (GIMS)
em uma pasta nova. O campo **Diffuse Texture** fica vazio no editor. A textura difusa fica no `.ytd` do
resource e o `.ydd` pronto mantém a referência externa. Preserve esses arquivos ao exportar uma edição.
As cores de vértice são `255 129 0 255` em Colour0 e `0 0 0 0` em Colour1 (Illumination).
No 3ds Max, a malha importada já tem **Skin e pesos em todos os vértices**. O **Attach** apaga o Skin da peça anexada.
Edite o objeto importado diretamente. Para unir objetos, use Skin Wrap e converta o resultado para Skin antes de
exportar. Se usar Attach, os vértices anexados ficam sem pesos de movimentação.

**A cabeça** (`Head`, `Face`, `Facepaint`, `MouthCrease`, maquiagem como `Blush`, `Eyeliner`, `Lipstick`) fica
**separada das roupas e é uma só** para todas: a malha do primeiro look que trouxer cabeça, na variação 000 (sem
"sem peça", para nunca sumir), **com uma textura por look** — `accs_diff_000_a_uni` (1º look), `_b_uni` (2º), `_c_uni`…
para trocar no FiveM com `SetPedComponentVariation(ped, 8, 0, <textura>, 0)` (no V3, componente 3). Só a cabeça:
peça com nome de cabeça que desce abaixo do pescoço (ex.: o `Blush` do The Sims, que é tronco/braços/mãos) vai junto
da peça de cima como corpo. No V3 os "outros itens" do `uppr` levam essa cabeça junto.
**Anéis** (`Ring…`) ficam separados no `hand` e **pulseiras** (`Bracelet…`) no `decl` — no V2/V3/Acessórios; uma
variação por look.

**Joias (pulseira, brinco, colar, unhas/`Fingernails`), as mãos e, no V3, o corpo (`Body`) vão sempre JUNTO da peça
de cima** (`jbib`) do mesmo look — cada parte de cima leva o corpo que veio com ela. Nada disso é copiado para a roupa
de outro look.
Look do The Sims sem `Top`/`Bottom` mas com outras peças (sapato, cabelo, chapéu): o `Body` dele é a roupa de corpo
inteiro (vestido/macacão) e vira o `jbib` desse look. Um corpo sozinho, sem nenhuma outra peça no look, fica de fora
(não vira um slot de corpo pelado). Um `.obj` com várias peças é um look; arquivos com uma peça
só na mesma pasta também contam como o mesmo look. O formato da peça vale mais que o nome: roupa que vai da perna
até o peito é corpo inteiro (`jbib`), mesmo que o nome diga sapato ou calça. Cabelo e roupas (parte de cima, de baixo e sapatos) **começam no 000**; nas outras categorias
(acessórios) a variação **000 é "sem peça"**, para poder tirar.

**`_glass`:** objetos como `hair_glass` ou `lipringright _glass` ficam na mesma peça do nome base (`hair`, `lipringright`).

**Peças separadas automaticamente:** cada objeto (`o`/`g`) dentro do `.obj` é uma peça — o exportador do
The Sims já separa assim. Um `.obj` com várias peças é um look; arquivos de uma peça só podem ser agrupados em pastas.

O conversor descobre o tipo de cada peça:
1. **Pelo nome** do objeto (ou do arquivo, se ele tiver uma peça só): `cabelo`, `blusa`, `biquini`, `saia`, `shorts`,
   `vestido`, `tenis`, `chapeu`, `orelha`, `laco`, `chupeta`, `oculos`, `mochila`, `asas`, `pelucia`, `colar`, `anel`,
   `brinco`, `unhas`, `maos`, `cabeca`… (em português ou inglês).
2. **Pela posição no corpo** (comparando com o esqueleto do SKELL): só nos pés → sapato; grande na cabeça → cabelo;
   no alto da cabeça → acima da cabeça; na frente do rosto → boca ou rosto (pelos ossos da boca e dos olhos);
   minúscula no pescoço/dedos/lado da cabeça → joia; encostada nas duas mãos → mãos do corpo; atrás das costas →
   mochila/asas; perto de uma mão → objeto na mão; da cintura para baixo → parte de baixo; tronco → parte de cima;
   do pé à cabeça → look completo; o resto → outro item.

**Textura no tamanho original e UVs originais:** a textura do The Sims fica no tamanho que veio (ex.: 1024×2048),
sem recorte e sem UV nova. Só o que não pertence à peça (outras roupas, cabelo…) é apagado, com 4 px de margem em
volta do que é usado. Peças com texturas diferentes no mesmo look viram **uma textura só, do mesmo tamanho**: no The
Sims cada peça usa a sua região do layout de UV, então cada uma fica no seu lugar. Só se duas texturas usarem a mesma
região é que vira um atlas em grade (com as UVs remapeadas).

### O que o conversor faz com a skin

| Etapa | Detalhe |
|---|---|
| Orientação | The Sims usa Y para cima; o GTA usa Z. O conversor gira a skin e descobre pelo esqueleto para que lado o ped olha. |
| Coordenadas | Aplica a Scale e o Move Z do SKELL (ex.: Fofuxo: pés em Z −0,994). |
| Pesos (movimentação) | **Copiados do corpo do SKELL**: cada vértice da skin acha o ponto mais próximo na superfície do corpo e usa os pesos dos ossos dali (no próprio corpo do SKELL o resultado é 100% igual ao original). Se o SKELL não trouxer o corpo, usa o rig automático pelos ossos. |
| Texturas | PNG/JPG → DXT5 com mipmaps, **na resolução original** (ex.: 1024×2048; só ajustada para potência de 2, máx. 4096) e com as UVs originais. Cada variação tem uma textura; peças com texturas diferentes no mesmo look viram uma só, cada uma na sua região. |
| Streamado (padrão) | Cada variação vira `<ped>^lowr_000_u.ydd` + `<ped>^lowr_diff_000_a_uni.ytd` (normal/spec embutidos no `.ydd`) e o `peds.meta` sai com `IsStreamedGfx = true`. |
| Não streamado | Todas as peças em `<ped>.ydd` e todas as texturas em `<ped>.ytd`, `IsStreamedGfx = false`. |
| Variações | Gera o `.ymt` com exatamente os componentes e peças que existem. |
| Conferência | Compila tudo com o CodeWalker e reabre cada arquivo gerado. |

Cada skin vira um ped com **spawn name próprio**, então dá para instalar várias skins do mesmo SKELL.
No jogo: `SetPedComponentVariation(ped, <componente>, <variação>, 0, 0)`.

### Exemplo do ZIP gerado com Closet V3
```
morgana/
├─ fxmanifest.lua
├─ peds.meta                         (IsStreamedGfx = true)
├─ LEIA-ME.txt                       (closet: categoria -> variações -> .obj)
└─ stream/
   ├─ morgana.yft                    (esqueleto do SKELL)
   ├─ morgana.ymt                    (variações)
   ├─ morgana^uppr_000_u.ydd  +  morgana^uppr_diff_000_a_uni.ytd
   ├─ morgana^berd_000_u.ydd  +  morgana^berd_diff_000_a_uni.ytd
   ├─ morgana^jbib_000_u.ydd  +  morgana^jbib_diff_000_a_uni.ytd
   ├─ morgana^lowr_000_u.ydd  +  morgana^lowr_diff_000_a_uni.ytd
   └─ morgana^feet_000_u.ydd  +  morgana^feet_diff_000_a_uni.ytd
```

## Outros formatos (arquivos já no padrão do GTA)

| Formato | O que faz |
|---|---|
| **Roupas (novos slots)** | Renumera cada peça para o próximo slot livre do SKELL (`jbib_000` → `jbib_012`). |
| **Replace** | Mantém a numeração original e só aplica o padrão de nomes do FiveM. |
| **Ped completo** | Ped addon já pronto (`.yft`/`.ymt`/componentes): renomeia, corrige o `peds.meta` e gera o `fxmanifest.lua`. |

Aceita `.zip`, `.rar`, `.7z` (também compactado dentro de compactado) ou arquivos soltos.

## Limitações conhecidas

- O rig é automático: fica bom no corpo, mas articulações muito dobradas podem esticar um pouco nas animações.
- Normal map e especular são lisos (o The Sims não exporta esses mapas).
- A identificação automática das peças pode errar em peças incomuns — a prévia mostra o resultado antes
  de converter. Se algo estiver no lugar errado, renomeie o `.obj` com o tipo (ex.: `cabelo_1.obj`).
- Props (chapéus/óculos como prop) não são gerados: acessórios de cabeça vão no componente Máscaras (1).
- Skins com muitos triângulos (centenas de milhares) funcionam, mas pesam no FiveM.
- O `rage-tool` usa o **CodeWalker.Core** (dexyfex), cujo código é publicado "para fins educacionais";
  avalie isso antes de uso comercial.

## Testes

Execute `npm test`. Os testes HTTP usam um banco temporário. A prova com uma skin do The Sims exige o `rage-tool`, o exemplo `saida-teste/skin_sims_teste.zip` e os arquivos `skell.yft` e `skell.ymt` em `data/skells/3/`. Se faltarem, esse teste é pulado.
