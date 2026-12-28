using System.Globalization;
using System.Text.RegularExpressions;
using AgHaritasi.Core.Identify;

namespace AgHaritasi.Core.Readers;

/// <summary>
/// Her modemde işleyen yol: kullanıcı modemin "bağlı cihazlar" sayfasını seçip yapıştırır, buradan MAC adresi ile yanındaki
/// bağlantı bilgisi okunur. Sayfa tablo da olabilir (her cihaz tek satır) kart listesi de (her cihaz birkaç satır). Kartlarda
/// alanın yeri cihazdan cihaza değişmez; bu yüzden her alan için MAC satırına göre sabit bir uzaklık aranır.
/// </summary>
public static partial class PastedTable
{
    private const int Reach = 8;

    public static RouterTable Parse(string text, string source = "Yapıştırdığın modem listesi")
    {
        var lines = text.ReplaceLineEndings("\n").Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0).ToArray();
        var anchors = Anchors(lines, Mac());
        var byIp = anchors.Count == 0;
        if (byIp) anchors = Anchors(lines, Ip());
        if (anchors.Count == 0) return new RouterTable(source, []);

        // Bir satırda birden çok cihaz varsa (tek satıra yapışmış tablo) satırı MAC'lerden böl.
        if (anchors.Select(a => a.Line).Distinct().Count() < anchors.Count)
        {
            lines = [.. lines.SelectMany(l => SplitByAnchor(l, byIp ? Ip() : Mac()))];
            anchors = Anchors(lines, byIp ? Ip() : Mac());
        }

        var medium = Offset(lines, anchors, l => MediumOf(l).Medium != Medium.Unknown);
        var ip = byIp ? 0 : Offset(lines, anchors, l => Ip().IsMatch(l));
        var signal = Offset(lines, anchors, l => Dbm().IsMatch(l));
        var rate = Offset(lines, anchors, l => Rate().IsMatch(l));
        var rows = new List<ClientRow>();
        foreach (var a in anchors)
        {
            var row = new ClientRow { Mac = byIp ? null : MacAddress.Normalize(a.Text), Ip = byIp ? a.Text : null };
            if (At(medium) is { } m)
            {
                var (kind, band, port) = MediumOf(m);
                row = row with { Medium = kind, Band = band, Port = port };
            }
            if (!byIp && At(ip) is { } i && Ip().Match(i) is { Success: true } im) row = row with { Ip = im.Value };
            if (At(signal) is { } s && Dbm().Match(s) is { Success: true } sm) row = row with { SignalDbm = int.Parse(sm.Groups[1].Value, CultureInfo.InvariantCulture) };
            if (At(rate) is { } r && Rate().Match(r) is { Success: true } rm)
            {
                var scale = rm.Groups[3].Value.StartsWith("g", StringComparison.OrdinalIgnoreCase) ? 1000 : 1;
                var first = Number(rm.Groups[1].Value) * scale;
                // Sayfaların hangisini önce yazdığı değişir; tek değer varsa iki yöne de o yazılır, iki değer varsa yön belirsizdir ve büyüğü alınmaz.
                if (rm.Groups[2].Success) first = Math.Min(first, Number(rm.Groups[2].Value) * scale);
                if (first > 0) row = row with { RateDown = first, RateUp = first };
            }
            if (rows.All(x => x.Mac != row.Mac || x.Ip != row.Ip)) rows.Add(row);

            string? At(int? offset)
            {
                if (offset is not { } o || a.Line + o < 0 || a.Line + o >= lines.Length) return null;
                // Uzaklık başka bir cihazın kaydına taşmasın.
                var from = Math.Min(a.Line, a.Line + o);
                var to = Math.Max(a.Line, a.Line + o);
                return anchors.Any(b => b.Line != a.Line && b.Line >= from && b.Line <= to) ? null : lines[a.Line + o];
            }
        }
        // MAC'i yazılmamış ama IP'si ve bağlantısı aynı satırda duran cihazlar da alınır.
        if (!byIp)
            foreach (var l in lines)
                if (!Mac().IsMatch(l) && Ip().Matches(l) is [{ } only] && MediumOf(l) is { Medium: not Medium.Unknown } m && rows.All(r => r.Ip != only.Value))
                    rows.Add(new ClientRow { Ip = only.Value, Medium = m.Medium, Band = m.Band, Port = m.Port });
        return new RouterTable(source, rows);
    }

    private readonly record struct Anchor(int Line, string Text);

    private static List<Anchor> Anchors(string[] lines, Regex what)
    {
        var list = new List<Anchor>();
        for (var i = 0; i < lines.Length; i++)
            foreach (Match m in what.Matches(lines[i]))
                if (m.Value is not ("00:00:00:00:00:00" or "FF:FF:FF:FF:FF:FF" or "0.0.0.0") && !m.Value.StartsWith("255.", StringComparison.Ordinal)) list.Add(new(i, m.Value));
        return list;
    }

    private static IEnumerable<string> SplitByAnchor(string line, Regex what)
    {
        var at = what.Matches(line).Select(m => m.Index).ToArray();
        if (at.Length < 2) { yield return line; yield break; }
        if (at[0] > 0) yield return line[..at[0]];
        for (var i = 0; i < at.Length; i++) yield return line[at[i]..(i + 1 < at.Length ? at[i + 1] : line.Length)];
    }

    /// <summary>En çok cihazda tutan uzaklık. Eşitlikte MAC'e yakın olan, o da eşitse altta olan.</summary>
    private static int? Offset(string[] lines, List<Anchor> anchors, Func<string, bool> has)
    {
        int? best = null;
        var most = 0;
        foreach (var o in Enumerable.Range(-Reach, 2 * Reach + 1).OrderBy(Math.Abs).ThenByDescending(x => x))
        {
            var n = 0;
            foreach (var a in anchors)
            {
                var i = a.Line + o;
                if (i < 0 || i >= lines.Length || !has(lines[i])) continue;
                var (from, to) = (Math.Min(a.Line, i), Math.Max(a.Line, i));
                if (!anchors.Any(b => b.Line != a.Line && b.Line >= from && b.Line <= to)) n++;
            }
            if (n > most) (most, best) = (n, o);
        }
        return best;
    }

    internal static (Medium Medium, string? Band, string? Port) MediumOf(string text)
    {
        var rest = Mac().Replace(text, " ");
        if (Band().Match(rest) is { Success: true } b)
        {
            var v = b.Value;
            return (Medium.Wifi, v.StartsWith('2') ? "2.4" : v.StartsWith('6') ? "6" : "5", null);
        }
        if (WifiWord().IsMatch(rest)) return (Medium.Wifi, null, null);
        if (WiredWord().Match(rest) is { Success: true } w)
        {
            var digits = new string([.. w.Value.Where(char.IsAsciiDigit)]);
            return (Medium.Wired, null, digits.Length > 0 ? "LAN " + digits : null);
        }
        return (Medium.Unknown, null, null);
    }

    private static double Number(string s) => double.Parse(s.Replace(',', '.'), CultureInfo.InvariantCulture);

    [GeneratedRegex(@"(?<![0-9A-F:-])(?:[0-9A-F]{2}[:-]){5}[0-9A-F]{2}(?![0-9A-F:-])", RegexOptions.IgnoreCase)] private static partial Regex Mac();
    [GeneratedRegex(@"(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])")] private static partial Regex Ip();
    [GeneratedRegex(@"(?<![\d.,])(?:2[.,]4\s?G(?:Hz)?|5\s?G(?:Hz)?|6\s?GHz)(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex Band();
    [GeneratedRegex(@"\b(?:Wi-?Fi|WLAN\w*|SSID[\s-]?\d*|Kablosuz|Wireless|802\.11\w*)\b|-\d{2}\s?dBm", RegexOptions.IgnoreCase)] private static partial Regex WifiWord();
    [GeneratedRegex(@"\b(?:(?:LAN|ETH|GE|Port)[\s_-]?\d{0,2}|Ethernet|Kablolu|Kablo|Wired)\b", RegexOptions.IgnoreCase)] private static partial Regex WiredWord();
    [GeneratedRegex(@"(-\d{2,3})\s?dBm", RegexOptions.IgnoreCase)] private static partial Regex Dbm();
    [GeneratedRegex(@"(\d+(?:[.,]\d+)?)\s?(?:/\s?(\d+(?:[.,]\d+)?)\s?)?([MG])(?:bps|bit/s|b/s|bits/s)", RegexOptions.IgnoreCase)] private static partial Regex Rate();
}
