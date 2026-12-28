using System.Net;

namespace AgHaritasi.Core.Readers;

/// <summary>Modemin (ya da yönetilen bir switch'in) bir istemci hakkında bildirdiği satır.</summary>
public sealed record ClientRow
{
    public string? Mac { get; init; }
    public string? Ip { get; init; }
    public string? Name { get; init; }
    public Medium Medium { get; init; }
    public string? Band { get; init; }
    public string? Port { get; init; }
    public string? Ssid { get; init; }
    public double? RateDown { get; init; }
    public double? RateUp { get; init; }
    public int? SignalDbm { get; init; }
    /// <summary>İstemcinin bağlı olduğu kutu modem değilse o kutunun MAC adresi.</summary>
    public string? ParentMac { get; init; }
}

public sealed record RouterTable(string Source, IReadOnlyList<ClientRow> Rows, string? Model = null);

public sealed record RouterLogin(IPAddress Host, string User, string Password);

/// <summary>
/// Modem modeline özel okuyucu. Yeni bir model için bu arayüzü uygulayıp <see cref="RouterReaders.All"/> listesine eklemek yeter.
/// </summary>
public interface IRouterReader
{
    string Id { get; }
    string Name { get; }
    /// <summary>Kullanıcıya hangi bilginin sorulacağı. Boş ise parola gerekmez.</summary>
    LoginNeed Need { get; }
    string? Hint { get; }
    /// <summary>Taramadan gelen ipuçlarına bakıp "bu modem benim işim" diyebilir mi?</summary>
    bool Matches(Device gateway, Net.Hints hints);
    Task<RouterTable> ReadAsync(RouterLogin login, CancellationToken ct);
}

public enum LoginNeed { None, UserAndPassword, PasswordOnly, Community }

/// <summary>Kullanıcıya olduğu gibi gösterilen okuma hatası.</summary>
public sealed class RouterReadException(string message, Exception? inner = null) : Exception(message, inner);
