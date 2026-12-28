using System.Text.RegularExpressions;
using AgHaritasi.Core.Net;

namespace AgHaritasi.Core.Identify;

/// <summary>Cihazın adını ve türünü, kendisinin söylediklerinden ve üreticisinden çıkarır.</summary>
public static partial class Classifier
{
    public static (string? Name, string? Source) NameOf(Hints h)
    {
        (string?, string)[] order =
        [
            (h.UpnpName is { } u && Generic().IsMatch(u.Trim()) ? null : h.UpnpName, "UPnP"), (Useful(h.DnsName), "modem"), (Useful(h.MdnsName), "mDNS"), (h.NetBiosName, "NetBIOS"),
        ];
        foreach (var (n, s) in order) if (!string.IsNullOrWhiteSpace(n)) return (Trim(n), s);
        return (null, null);

        static string? Useful(string? n) => n is null || IpLike().IsMatch(n) || Nameless().IsMatch(n) || n is "*" ? null : n;
        static string Trim(string n) => n.Length > 48 ? n[..48] : n;
    }

    public static string? ModelOf(Hints h)
    {
        var model = h.UpnpModel ?? h.MdnsModel;
        if (model is null) return null;
        return h.UpnpMaker is { } mk && h.UpnpModel is not null && !model.Contains(mk, StringComparison.OrdinalIgnoreCase) && mk.Length < 24 ? $"{mk} {model}" : model;
    }

    /// <summary>Tür ve neden öyle dendiği. Neden, ayrıntı panelinde kullanıcıya gösterilir.</summary>
    public static (DeviceKind Kind, string? Reason) KindOf(Hints h, string? vendor, bool randomMac, bool isGateway, string? name, int ttl)
    {
        if (isGateway) return (DeviceKind.Router, "Ağ geçidi: internete bu cihazdan çıkılıyor");
        bool Svc(params string[] s) => s.Any(h.Services.Contains);
        bool Upnp(string s) => h.UpnpTypes.Any(t => t.Contains(s, StringComparison.OrdinalIgnoreCase));
        var text = string.Join(' ', new[] { name, h.UpnpName, h.UpnpModel, h.MdnsModel, h.HttpTitle }.Where(x => x is not null));
        var v = vendor ?? "";

        if (Upnp("WLANAccessPoint") || AccessPoint().IsMatch(text)) return (DeviceKind.AccessPoint, "Adı ya da modeli bir tekrarlayıcı veya erişim noktası");
        if (h.Ports.Contains(9100) || h.Ports.Contains(515) || Svc("_printer", "_pdl-datastream") || Printer().IsMatch(text)) return (DeviceKind.Printer, "Yazdırma hizmeti sunuyor");
        if (Console().IsMatch(text) || v is "Nintendo" or "Sony PlayStation") return (DeviceKind.Console, "Üreticisi ya da adı bir oyun konsolu");
        if (Upnp("MediaRenderer") && Tv().IsMatch(text + " " + v) || Svc("_androidtvremote2") || h.Ports.Contains(8060) || Tv().IsMatch(text)) return (DeviceKind.Tv, "TV olarak tanıtıyor");
        if (v == "Vestel") return (DeviceKind.Tv, "Üreticisi Vestel, çoğunlukla TV");
        if (h.Ports.Contains(1400) || Svc("_sonos") || Speaker().IsMatch(text) || v is "Sonos" or "Bose" or "Harman") return (DeviceKind.Speaker, "Ses cihazı olarak tanıtıyor");
        if (Svc("_googlecast")) return (DeviceKind.Tv, "Chromecast hizmeti sunuyor");
        if (h.Ports.Contains(554) || v is "Hikvision" or "Dahua" or "Reolink" || Camera().IsMatch(text)) return (DeviceKind.Camera, "Görüntü yayını portu açık ya da üreticisi kamera yapıyor");
        if (v is "Synology" or "QNAP" or "Western Digital" || Nas().IsMatch(text)) return (DeviceKind.Storage, "Üreticisi ya da adı bir ağ diski");
        if (Tablet().IsMatch(text)) return (DeviceKind.Tablet, "Adı bir tablet");
        if (Phone().IsMatch(text) || h.Ports.Contains(62078) || Svc("_apple-mobdev2")) return (DeviceKind.Phone, "Adı ya da hizmetleri bir telefon");
        if (Svc("_hap", "_matter", "_esphomelib", "_shelly", "_hue") || v is "Espressif" or "Tuya" or "Shelly" or "Sonoff" or "Philips Hue" || Smart().IsMatch(text))
            return (DeviceKind.SmartHome, v is "Espressif" or "Tuya" ? $"Üreticisi {v}: akıllı priz, ampul gibi cihazlarda kullanılır" : "Akıllı ev hizmeti sunuyor");
        if (h.Ports.Contains(3389) || h.Ports.Contains(445) || h.NetBiosName is not null || Computer().IsMatch(text)) return (DeviceKind.Computer, "Dosya paylaşımı ya da bilgisayar adı");
        if (Svc("_workstation", "_nvstream", "_ssh") || ttl is > 64 and <= 128) return (DeviceKind.Computer, ttl is > 64 and <= 128 ? "Ping yanıtı Windows'unkine benziyor" : "Bilgisayar hizmeti sunuyor");
        if (v is "Raspberry Pi") return (DeviceKind.Computer, "Üreticisi Raspberry Pi");
        if (v is "Cisco" or "Ubiquiti" or "MikroTik" or "AirTies") return (DeviceKind.AccessPoint, $"Üreticisi {v}, ağ cihazı yapıyor");
        if (randomMac) return (DeviceKind.Phone, "Adresi gizlilik için rastgele: çoğunlukla telefon ya da tablet");
        if (v is "Xiaomi" or "OPPO" or "vivo" or "OnePlus" or "Honor" or "realme" or "General Mobile" or "Motorola" or "Sony Mobile") return (DeviceKind.Phone, $"Üreticisi {v}");
        return (DeviceKind.Unknown, null);
    }

    [GeneratedRegex(@"^\d+[-.]\d+[-.]\d+[-.]\d+$|^ip-|^host-\d")] private static partial Regex IpLike();
    /// <summary>Ad yerine donanım adresi ya da her evde aynı olan genel ad.</summary>
    [GeneratedRegex(@"^([0-9a-f]{2}[-_:]?){6}$|^(localhost|unknown|_?gateway|hgw|router|homerouter|modem)$", RegexOptions.IgnoreCase)] private static partial Regex Nameless();
    /// <summary>Cihazı değil UPnP görevini anlatan adlar; modeli ya da üreticisi daha çok şey söyler.</summary>
    [GeneratedRegex(@"^(upnp[ _-]?)?(igd|internet ?gateway ?device|wan ?(connection ?)?device|root ?device|media ?renderer)([ _:-]?v?\d+)?$", RegexOptions.IgnoreCase)] private static partial Regex Generic();
    [GeneratedRegex(@"repeater|extender|tekrarlay|access ?point|\bmesh\b|\bdeco\b|\borbi\b|\beero\b|\bRE\d{3}\b|\bTL-WA\d|FRITZ!?Repeater|\bAir ?4\d{3}\b|\bbuddy\b", RegexOptions.IgnoreCase)] private static partial Regex AccessPoint();
    [GeneratedRegex(@"laserjet|officejet|deskjet|ecotank|pixma|printer|yaz[ıi]c[ıi]|\bMFC-|\bDCP-|\bEPSON", RegexOptions.IgnoreCase)] private static partial Regex Printer();
    [GeneratedRegex(@"playstation|\bPS[345]\b|xbox|nintendo|steam ?deck", RegexOptions.IgnoreCase)] private static partial Regex Console();
    [GeneratedRegex(@"\bTV\b|bravia|webos|tizen|roku|fire ?tv|android ?tv|apple ?tv|shield|chromecast|\bQE\d\d|\bUE\d\d|\[TV\]|vestel|televizyon", RegexOptions.IgnoreCase)] private static partial Regex Tv();
    [GeneratedRegex(@"sonos|soundbar|homepod|echo( dot| show)?\b|speaker|hoparl|\bnest (mini|audio)|soundtouch", RegexOptions.IgnoreCase)] private static partial Regex Speaker();
    [GeneratedRegex(@"camera|kamera|ipcam|\bcam\b|doorbell|\bNVR\b|\bDVR\b", RegexOptions.IgnoreCase)] private static partial Regex Camera();
    [GeneratedRegex(@"diskstation|\bNAS\b|truenas|unraid|mycloud", RegexOptions.IgnoreCase)] private static partial Regex Nas();
    [GeneratedRegex(@"\bipad\b|tablet|galaxy[- ]tab|\bSM-[TX]\d", RegexOptions.IgnoreCase)] private static partial Regex Tablet();
    [GeneratedRegex(@"iphone|android|galaxy|\bSM-[AGNSFM]\d|redmi|\bpoco\b|pixel|huawei[-_ ]?p\d|\bmi[- ]?\d|telefon", RegexOptions.IgnoreCase)] private static partial Regex Phone();
    [GeneratedRegex(@"\besp[-_ ]|tasmota|sonoff|shelly|smart ?(plug|bulb|life)|\bpriz\b|ampul|vacuum|roborock|dreame|thermostat|yeelight|hue bridge", RegexOptions.IgnoreCase)] private static partial Regex Smart();
    [GeneratedRegex(@"desktop-|laptop-|macbook|imac|\bpc\b|-pc\b|thinkpad|raspberrypi|bilgisayar", RegexOptions.IgnoreCase)] private static partial Regex Computer();
}
