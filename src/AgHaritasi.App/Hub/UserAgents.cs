using System.Text.RegularExpressions;
using AgHaritasi.Core;

namespace AgHaritasi.App.Hub;

public static partial class UserAgents
{
    public static (DeviceKind Kind, string? Name) Read(PeerHello h)
    {
        if (h.Kind == PeerKind.Program) return (DeviceKind.Computer, h.Name);
        var ua = h.UserAgent ?? "";
        if (Has("SmartTV", "SMART-TV", "Tizen", "Web0S", "webOS", "BRAVIA", "Android TV", "AFT", "HbbTV", "GoogleTV")) return (DeviceKind.Tv, "Televizyon");
        if (Has("PlayStation", "Xbox", "Nintendo")) return (DeviceKind.Console, "Oyun konsolu");
        if (Has("iPhone")) return (DeviceKind.Phone, "iPhone");
        if (Has("iPad")) return (DeviceKind.Tablet, "iPad");
        if (Has("Android")) return Has("Mobile") ? (DeviceKind.Phone, AndroidModel(ua) ?? "Android telefon") : (DeviceKind.Tablet, AndroidModel(ua) ?? "Android tablet");
        if (Has("Windows NT")) return (DeviceKind.Computer, "Windows bilgisayar");
        if (Has("Macintosh")) return (DeviceKind.Computer, "Mac");
        if (Has("Linux", "CrOS")) return (DeviceKind.Computer, "Bilgisayar");
        return (DeviceKind.Unknown, null);

        bool Has(params string[] words) => words.Any(w => ua.Contains(w, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>Chrome artık modeli "K" diye gizliyor; gerçek bir model yazıyorsa kullanılır.</summary>
    private static string? AndroidModel(string ua) => Model().Match(ua) is { Success: true } m && m.Groups[1].Value.Trim() is { Length: > 2 } v ? v : null;

    [GeneratedRegex(@"Android [\d.]+; ([^;)]+?)(?: Build/[^)]*)?\)")] private static partial Regex Model();
}
