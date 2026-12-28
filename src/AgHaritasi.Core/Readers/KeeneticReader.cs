using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using AgHaritasi.Core.Net;

namespace AgHaritasi.Core.Readers;

/// <summary>
/// Keenetic: modemin kendi yönetim arayüzünün kullandığı RCI adresleri. Parola ağdan açık geçmez, modemin verdiği tek kullanımlık
/// değerle özetlenir. Yalnızca okur, hiçbir ayarı değiştirmez.
/// </summary>
public sealed class KeeneticReader : IRouterReader
{
    public string Id => "keenetic";
    public string Name => "Keenetic";
    public LoginNeed Need => LoginNeed.UserAndPassword;
    public string? Hint => "Modem arayüzüne girdiğin kullanıcı adı ve parola. Kullanıcı adı genelde admin.";
    public bool Matches(Device gateway, Hints hints) => RouterReaders.Mentions(gateway, hints, "keenetic", "netcraze");

    public async Task<RouterTable> ReadAsync(RouterLogin login, CancellationToken ct)
    {
        using var http = new HttpClient(new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false, CookieContainer = new CookieContainer(), ConnectTimeout = TimeSpan.FromSeconds(4) })
        { BaseAddress = new Uri($"http://{login.Host}/"), Timeout = TimeSpan.FromSeconds(12), MaxResponseContentBufferSize = RouterReaders.MaxReply };
        try
        {
            await SignInAsync(http, login, ct);
            var hosts = await GetAsync(http, "rci/show/ip/hotspot", ct);
            var radios = await GetAsync(http, "rci/show/interface", ct);
            var version = await GetAsync(http, "rci/show/version", ct);
            return Map(hosts, radios, Text(version, "model"));
        }
        catch (Exception e) when (e is HttpRequestException or JsonException || (e is TaskCanceledException && !ct.IsCancellationRequested))
        { throw new RouterReadException("Keenetic'e ulaşılamadı. Modemin arayüzü bu bilgisayarda tarayıcıdan açılıyor mu?", e); }
    }

    private static async Task SignInAsync(HttpClient http, RouterLogin login, CancellationToken ct)
    {
        using var probe = await http.GetAsync("auth", ct);
        if (probe.IsSuccessStatusCode) return;
        var realm = Header(probe.Headers, "X-NDM-Realm");
        var challenge = Header(probe.Headers, "X-NDM-Challenge");
        if (probe.StatusCode != HttpStatusCode.Unauthorized || realm is null || challenge is null)
            throw new RouterReadException("Bu modem beklenen Keenetic girişini sunmuyor. Bağlı cihazlar listesini yapıştırma yolunu kullan.");
        var body = new JsonObject { ["login"] = login.User, ["password"] = Answer(login.User, realm, login.Password, challenge) }.ToJsonString();
        using var reply = await http.PostAsync("auth", new StringContent(body, Encoding.UTF8, "application/json"), ct);
        if (!reply.IsSuccessStatusCode) throw new RouterReadException("Keenetic kullanıcı adını ya da parolayı kabul etmedi.");
    }

    internal static string Answer(string user, string realm, string password, string challenge)
    {
        var inner = Convert.ToHexStringLower(MD5.HashData(Encoding.UTF8.GetBytes($"{user}:{realm}:{password}")));
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(challenge + inner)));
    }

    private static async Task<JsonNode?> GetAsync(HttpClient http, string path, CancellationToken ct)
    {
        using var r = await http.GetAsync(path, ct);
        if (r.StatusCode == HttpStatusCode.NotFound) return null;
        r.EnsureSuccessStatusCode();
        return JsonNode.Parse(await r.Content.ReadAsStringAsync(ct));
    }

    internal static RouterTable Map(JsonNode? hosts, JsonNode? radios, string? model)
    {
        var rows = new List<ClientRow>();
        foreach (var h in Items(hosts is JsonObject o ? o["host"] : hosts))
        {
            if (Text(h, "mac") is not { } mac) continue;
            if (Bool(h, "active") == false && Text(h, "link") != "up") continue;
            var ap = Text(h, "ap");
            var wifi = ap is not null || Text(h, "ssid") is not null;
            var port = Text(h, "port");
            var rate = wifi ? Num(h, "txrate") : Num(h, "speed");
            rows.Add(new ClientRow
            {
                Mac = mac, Ip = Text(h, "ip"), Name = Text(h, "name") ?? Text(h, "hostname"),
                Medium = wifi ? Medium.Wifi : port is not null || Num(h, "speed") is not null ? Medium.Wired : Medium.Unknown,
                Band = wifi ? BandOf(ap, radios) : null, Port = !wifi && port is not null ? "LAN " + port : null, Ssid = Text(h, "ssid"),
                RateDown = rate, RateUp = wifi ? null : rate, SignalDbm = (int?)Num(h, "rssi"), ParentMac = Text(h, "via") is { } via && !via.Equals(mac, StringComparison.OrdinalIgnoreCase) ? via : null,
            });
        }
        return new RouterTable("Keenetic modem", rows, model);
    }

    /// <summary>Bandı ad sırasından değil, telsizin kendi kaydından okur; üç bantlı modemlerde sıra yanıltır.</summary>
    private static string? BandOf(string? ap, JsonNode? radios)
    {
        if (ap is null || radios is not JsonObject all) return null;
        var band = Text(all[ap.Split('/')[0]], "band");
        return band switch { null => null, _ when band.StartsWith('2') => "2.4", _ when band.StartsWith('5') => "5", _ when band.StartsWith('6') => "6", _ => null };
    }

    private static IEnumerable<JsonNode> Items(JsonNode? n) => n switch { JsonArray a => a.OfType<JsonNode>(), JsonObject o => [o], _ => [] };
    private static string? Text(JsonNode? n, string key) => n is JsonObject o && o[key] is JsonValue v && v.ToString() is { Length: > 0 } s ? s : null;
    private static double? Num(JsonNode? n, string key) => double.TryParse(Text(n, key), System.Globalization.CultureInfo.InvariantCulture, out var d) ? d : null;
    private static bool? Bool(JsonNode? n, string key) => Text(n, key) switch { "true" or "yes" => true, "false" or "no" => false, _ => null };
    private static string? Header(HttpResponseHeaders h, string name) => h.TryGetValues(name, out var v) ? v.FirstOrDefault() : null;
}
