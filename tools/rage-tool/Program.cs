// rage-tool: ponte entre o bot (Node) e o CodeWalker.Core.
//
//   rage-tool toxml   <arquivo.ydd|ytd|yft|ymt>  <pasta-saida>
//       Gera <nome>.<ext>.xml (texturas .dds vão para <pasta-saida>/<nome>/)
//   rage-tool fromxml <arquivo.<ext>.xml>        <arquivo-saida>
//       Compila o XML no formato binário do GTA. Texturas são lidas da pasta
//       com o mesmo nome do arquivo (ex.: lowr_000_u.ydd.xml -> lowr_000_u/).
//   rage-tool lote <pasta>
//       Compila todos os *.ydd.xml / *.ytd.xml / *.ymt.xml da pasta (saída sem o .xml)
//       e reabre cada arquivo gerado para conferir.
//   rage-tool ymt-gerar <base.ymt> <componentes> <saida.ymt> [empacotado]
//       Gera o .ymt do ped a partir do .ymt do SKELL. <componentes> é
//       "comp:quantidade,…" (ex.: "0:1,2:3,4:5"): só esses componentes ficam no ped,
//       cada drawable com 1 textura "_u"/"uni" (lowr_000_u + lowr_diff_000_a_uni).
//       Padrão: ped streamado (peças em arquivos separados). "empacotado": tudo no <ped>.ydd/.ytd.

using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading;
using System.Xml;
using CodeWalker.GameFiles;

static class Program
{
    static int Main(string[] args)
    {
        Thread.CurrentThread.CurrentCulture = CultureInfo.InvariantCulture;
        try
        {
            switch (args.Length > 0 ? args[0] : "")
            {
                case "toxml" when args.Length >= 3: return ToXml(args[1], args[2]);
                case "fromxml" when args.Length >= 3: return FromXml(args[1], args[2]);
                case "lote" when args.Length >= 2: return Lote(args[1]);
                case "ymt-gerar" when args.Length >= 4:
                    return YmtGerar(args[1], args[2], args[3], args.Length >= 5 && args[4] == "empacotado");
                default:
                    Console.Error.WriteLine("uso: rage-tool toxml <arquivo> <pasta> | fromxml <arquivo.xml> <saida> | lote <pasta> | ymt-gerar <base.ymt> <comp:qtd,…> <saida.ymt>");
                    return 2;
            }
        }
        catch (Exception e)
        {
            Console.Error.WriteLine(e.ToString());
            return 1;
        }
    }

    static (RpfFileEntry entry, byte[] data) Abrir(string arquivo)
    {
        var data = File.ReadAllBytes(arquivo);
        var entry = RpfFile.CreateResourceFileEntry(ref data, 0);
        data = ResourceBuilder.Decompress(data);
        entry.Name = Path.GetFileName(arquivo);
        entry.NameLower = entry.Name.ToLowerInvariant();
        return (entry, data);
    }

    static int ToXml(string input, string outDir)
    {
        Directory.CreateDirectory(outDir);
        var (entry, data) = Abrir(input);
        var xml = MetaXml.GetXml(entry, data, out string fname, outDir);
        if (string.IsNullOrEmpty(xml))
        {
            Console.Error.WriteLine("não consegui converter o arquivo para XML");
            return 1;
        }
        var saida = Path.Combine(outDir, fname);
        File.WriteAllText(saida, xml);
        Console.WriteLine(saida);
        return 0;
    }

    static byte[] Compilar(string xmlPath)
    {
        var caminho = Path.GetFullPath(xmlPath);
        var formato = XmlMeta.GetXMLFormat(Path.GetFileName(caminho).ToLowerInvariant(), out int corte);
        var pastaTexturas = caminho.Substring(0, caminho.Length - corte);
        pastaTexturas = Path.Combine(Path.GetDirectoryName(pastaTexturas), Path.GetFileNameWithoutExtension(pastaTexturas));
        var doc = new XmlDocument();
        doc.LoadXml(File.ReadAllText(caminho));
        return XmlMeta.GetData(doc, formato, pastaTexturas)
            ?? throw new Exception($"XML inválido para o formato {formato}: {Path.GetFileName(caminho)}");
    }

    static int FromXml(string input, string output)
    {
        File.WriteAllBytes(output, Compilar(input));
        Console.WriteLine(output);
        return 0;
    }

    static int Lote(string pasta)
    {
        var xmls = Directory.GetFiles(pasta, "*.xml")
            .Where(f => f.EndsWith(".ydd.xml", StringComparison.OrdinalIgnoreCase)
                     || f.EndsWith(".ytd.xml", StringComparison.OrdinalIgnoreCase)
                     || f.EndsWith(".ymt.xml", StringComparison.OrdinalIgnoreCase))
            .OrderBy(f => f, StringComparer.OrdinalIgnoreCase)
            .ToArray();
        foreach (var xml in xmls)
        {
            var saida = xml.Substring(0, xml.Length - 4);
            File.WriteAllBytes(saida, Compilar(xml));
            // Confere: o arquivo gerado precisa abrir de novo.
            var (entry, data) = Abrir(saida);
            if (string.IsNullOrEmpty(MetaXml.GetXml(entry, data, out _, "")))
                throw new Exception($"o arquivo gerado não abre: {Path.GetFileName(saida)}");
            Console.WriteLine(saida);
        }
        return 0;
    }

    static XmlElement Filho(XmlNode n, string nome) =>
        (XmlElement)n.SelectSingleNode(nome) ?? throw new Exception($"o .ymt base não tem {nome}");

    static int YmtGerar(string baseYmt, string spec, string output, bool empacotado)
    {
        // "comp:qtd" (uma textura por drawable) ou "comp:qtd:t0.t1.…" (nº de texturas de cada drawable: a, b, c…)
        var componentes = new SortedDictionary<int, int[]>();
        foreach (var par in spec.Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries))
        {
            var p = par.Split(':');
            int c = int.Parse(p[0]), q = int.Parse(p[1]);
            if (c < 0 || c > 11 || q < 1 || q > 255) throw new Exception($"componente/quantidade inválido: {par}");
            var texturas = p.Length >= 3 ? p[2].Split('.').Select(int.Parse).ToArray() : Enumerable.Repeat(1, q).ToArray();
            if (texturas.Length != q || texturas.Any(t => t < 1 || t > 26)) throw new Exception($"texturas inválidas: {par}");
            componentes[c] = texturas;
        }
        if (componentes.Count == 0) throw new Exception("nenhum componente informado");

        var (entry, data) = Abrir(baseYmt);
        var doc = new XmlDocument();
        doc.LoadXml(MetaXml.GetXml(entry, data, out _, ""));
        var raiz = doc.DocumentElement;

        // Streamado: drawables e texturas em arquivos separados (ped^lowr_000_u.ydd …).
        // Empacotado: tudo dentro de ped.ydd/ped.ytd (como os peds normais do jogo).
        var streamado = empacotado ? "false" : "true";
        Filho(raiz, "bHasTexVariations").SetAttribute("value", streamado);
        Filho(raiz, "bHasDrawblVariations").SetAttribute("value", streamado);

        // Modelos tirados do próprio .ymt do SKELL.
        var lista = Filho(raiz, "aComponentData3");
        var modeloComp = lista.SelectSingleNode("Item")?.CloneNode(true) ?? throw new Exception("o .ymt base não tem componentes");
        var modeloDrawbl = modeloComp.SelectSingleNode("aDrawblData3/Item").CloneNode(true);
        ((XmlElement)modeloDrawbl.SelectSingleNode("propMask")).SetAttribute("value", "1"); // tipo 0 = "_u"
        ((XmlElement)modeloDrawbl.SelectSingleNode("numAlternatives")).SetAttribute("value", "0");
        var texs = modeloDrawbl.SelectSingleNode("aTexData");
        var modeloTex = texs.SelectSingleNode("Item").CloneNode(true);
        ((XmlElement)modeloTex.SelectSingleNode("texId")).SetAttribute("value", "0"); // 0 = "uni"
        texs.RemoveAll();
        ((XmlElement)texs).SetAttribute("itemType", "CPVTextureData");
        texs.AppendChild(modeloTex);
        var cloth = modeloDrawbl.SelectSingleNode("clothData/ownsCloth") as XmlElement;
        cloth?.SetAttribute("value", "false");

        var infos = Filho(raiz, "compInfos");
        var modeloInfo = infos.SelectSingleNode("Item")?.CloneNode(true) ?? throw new Exception("o .ymt base não tem compInfos");

        lista.RemoveAll();
        lista.SetAttribute("itemType", "CPVComponentData");
        infos.RemoveAll();
        infos.SetAttribute("itemType", "CComponentInfo");
        var avail = Enumerable.Repeat("255", 12).ToArray();
        var indice = 0;
        foreach (var (comp, texturas) in componentes)
        {
            var qtd = texturas.Length;
            avail[comp] = (indice++).ToString();
            var item = modeloComp.CloneNode(true);
            // numAvailTex = total de texturas do componente (somando todos os drawables)
            ((XmlElement)item.SelectSingleNode("numAvailTex")).SetAttribute("value", texturas.Sum().ToString());
            var drawbls = (XmlElement)item.SelectSingleNode("aDrawblData3");
            drawbls.RemoveAll();
            drawbls.SetAttribute("itemType", "CPVDrawblData");
            for (int i = 0; i < qtd; i++)
            {
                var drawbl = modeloDrawbl.CloneNode(true);
                var texDoDrawbl = (XmlElement)drawbl.SelectSingleNode("aTexData");
                texDoDrawbl.RemoveAll();
                texDoDrawbl.SetAttribute("itemType", "CPVTextureData");
                for (int t = 0; t < texturas[i]; t++) texDoDrawbl.AppendChild(modeloTex.CloneNode(true)); // a, b, c… (todas "uni")
                drawbls.AppendChild(drawbl);
            }
            lista.AppendChild(item);

            for (int i = 0; i < qtd; i++)
            {
                var info = modeloInfo.CloneNode(true);
                Filho(info, "pedXml_audioID").InnerText = "none";
                Filho(info, "pedXml_audioID2").InnerText = "none";
                Filho(info, "pedXml_compIdx").SetAttribute("value", comp.ToString());
                Filho(info, "pedXml_drawblIdx").SetAttribute("value", i.ToString());
                infos.AppendChild(info);
            }
        }
        Filho(raiz, "availComp").InnerText = string.Join(" ", avail);

        // Sem conjuntos prontos nem props (o bot não gera props).
        var sets = Filho(raiz, "aSelectionSets");
        sets.RemoveAll();
        sets.SetAttribute("itemType", "CPedSelectionSet");
        var props = Filho(raiz, "propInfo");
        Filho(props, "numAvailProps").SetAttribute("value", "0");
        foreach (var nome in new[] { "aPropMetaData", "aAnchors" })
        {
            var n = Filho(props, nome);
            var tipo = n.GetAttribute("itemType");
            n.RemoveAll();
            if (!string.IsNullOrEmpty(tipo)) n.SetAttribute("itemType", tipo);
        }

        var saida = XmlMeta.GetData(doc, MetaFormat.RSC, "") ?? throw new Exception("não consegui gerar o .ymt");
        File.WriteAllBytes(output, saida);
        Console.WriteLine(output);
        return 0;
    }
}
