using System.Globalization;
using System.Text;
using System.Xml;
using System.Xml.Linq;
using AgHaritasi.Core.Net;

namespace AgHaritasi.Core.Readers;

/// <summary>FRITZ!Box: TR-064 "Hosts" hizmeti. Cihaz listesi ve bağlantı türü parola istemez.</summary>
public sealed class FritzBoxReader : IRouterReader
{
    private const string Service = "urn:dslforum-org:service:Hosts:1";
    public string Id => "fritzbox";
    public string Name => "FRITZ!Box";
    public LoginNeed Need => LoginNeed.None;
    public string? Hint => "Modemde Ev ağı > Ağ > Ağ ayarları altında \"Uygulamaların erişimine izin ver\" açık olmalı.";
    public bool Matches(Device gateway, Hints hints) => RouterReaders.Mentions(gateway, hints, "fritz", "AVM");

    public async Task<RouterTable> ReadAsync(RouterLogin login, CancellationToken ct)
    {
        using var http = new HttpClient(new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(4) })
        { BaseAddress = new Uri($"http://{login.Host}:49000/"), Timeout = TimeSpan.FromSeconds(10), MaxResponseContentBufferSize = RouterReaders.MaxReply };
        try
        {
            var count = await CallAsync(http, "GetHostNumberOfEntries", "", ct);
            if (!int.TryParse(count.GetValueOrDefault("NewHostNumberOfEntries"), CultureInfo.InvariantCulture, out var n)) throw new RouterReadException("FRITZ!Box beklenen yanıtı vermedi.");
            var rows = new List<ClientRow>();
            for (var i = 0; i < Math.Min(n, 512); i++)
            {
                var e = await CallAsync(http, "GetGenericHostEntry", $"<NewIndex>{i}</NewIndex>", ct);
                if (Row(e) is { } row) rows.Add(row);
            }
            return new RouterTable("FRITZ!Box modem", rows, "FRITZ!Box");
        }
        catch (Exception e) when (e is HttpRequestException or XmlException || (e is TaskCanceledException && !ct.IsCancellationRequested))
        { throw new RouterReadException("FRITZ!Box yanıt vermedi. Uygulama erişimi modemde kapalı olabilir.", e); }
    }

    internal static ClientRow? Row(IReadOnlyDictionary<string, string> e)
    {
        if (e.GetValueOrDefault("NewActive") != "1") return null;
        return new ClientRow
        {
            Mac = e.GetValueOrDefault("NewMACAddress"), Ip = e.GetValueOrDefault("NewIPAddress"), Name = e.GetValueOrDefault("NewHostName"),
            Medium = e.GetValueOrDefault("NewInterfaceType") switch { "Ethernet" => Medium.Wired, "802.11" => Medium.Wifi, "HomePlug" => Medium.Powerline, _ => Medium.Unknown },
        };
    }

    private static async Task<Dictionary<string, string>> CallAsync(HttpClient http, string action, string args, CancellationToken ct)
    {
        var xml = $"""<?xml version="1.0" encoding="utf-8"?><s:Envelope s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/" xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:{action} xmlns:u="{Service}">{args}</u:{action}></s:Body></s:Envelope>""";
        using var req = new HttpRequestMessage(HttpMethod.Post, "upnp/control/hosts") { Content = new StringContent(xml, Encoding.UTF8, "text/xml") };
        req.Headers.TryAddWithoutValidation("SOAPAction", $"\"{Service}#{action}\"");
        using var r = await http.SendAsync(req, ct);
        if (!r.IsSuccessStatusCode) throw new RouterReadException($"FRITZ!Box isteği geri çevirdi ({(int)r.StatusCode}). Uygulama erişimi modemde kapalı olabilir.");
        using var reader = XmlReader.Create(new StringReader(await r.Content.ReadAsStringAsync(ct)), new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null });
        return XDocument.Load(reader).Descendants().Where(x => x.Name.LocalName.StartsWith("New", StringComparison.Ordinal)).GroupBy(x => x.Name.LocalName).ToDictionary(g => g.Key, g => g.First().Value);
    }
}
