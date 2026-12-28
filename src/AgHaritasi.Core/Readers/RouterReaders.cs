namespace AgHaritasi.Core.Readers;

public static class RouterReaders
{
    /// <summary>Modem yanıtı en çok bu kadar okunur; modem gibi davranan bir cihaz belleği dolduramasın.</summary>
    internal const int MaxReply = 8 * 1024 * 1024;

    /// <summary>Yeni bir modem desteği eklerken tek değişecek yer.</summary>
    public static readonly IReadOnlyList<IRouterReader> All = [new KeeneticReader(), new FritzBoxReader()];

    public static IRouterReader? Find(string id) => All.FirstOrDefault(r => r.Id == id);

    public static IRouterReader? For(Device gateway, Net.Hints? hints) => All.FirstOrDefault(r => r.Matches(gateway, hints ?? new Net.Hints()));

    internal static bool Mentions(Device gateway, Net.Hints h, params string[] words) =>
        words.Any(w => new[] { gateway.Vendor, gateway.Name, gateway.Model, h.UpnpMaker, h.UpnpModel, h.UpnpName, h.HttpTitle, h.HttpServer, h.DnsName }
            .Any(t => t?.Contains(w, StringComparison.OrdinalIgnoreCase) == true));
}
