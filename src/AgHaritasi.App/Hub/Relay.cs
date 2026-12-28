using System.Net;
using System.Text.RegularExpressions;

namespace AgHaritasi.App.Hub;

/// <summary>
/// İki tarayıcıyı birbirine tanıtır. Tarayıcılar gizlilik için adreslerini "xxxx.local" diye saklar ve çoğu telefon bu adı çözemez;
/// ikisi de zaten merkeze bağlı olduğundan merkez, gördüğü gerçek yerel adresi yerine koyar.
/// </summary>
public static partial class Relay
{
    public static RtcSignal Rewrite(RtcSignal s, IPAddress sender) => s with
    {
        Sdp = s.Sdp is null ? null : LocalName().Replace(s.Sdp, sender.ToString()),
        Candidate = s.Candidate is null ? null : LocalName().Replace(s.Candidate, sender.ToString()),
    };

    [GeneratedRegex(@"\b[0-9a-f-]{8,}\.local\b", RegexOptions.IgnoreCase)] private static partial Regex LocalName();
}
