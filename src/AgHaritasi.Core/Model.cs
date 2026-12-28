namespace AgHaritasi.Core;

public enum DeviceKind { Unknown, Router, AccessPoint, Switch, Computer, Phone, Tablet, Tv, Printer, Camera, SmartHome, Speaker, Console, Storage }

public enum Medium { Unknown, Wired, Wifi, Powerline }

/// <summary>Bir bilginin nereden geldiği. Sıra önemlidir: büyük olan küçüğü ezer.</summary>
public enum Certainty { None, Guess, Strong, Certain, Manual }

public sealed record Device
{
    public required string Id { get; init; }
    public required string Ip { get; init; }
    public string? Mac { get; init; }
    public bool RandomMac { get; init; }
    public string? Vendor { get; init; }
    public string? Name { get; init; }
    public string? NameSource { get; init; }
    /// <summary>Kullanıcının verdiği ad. Doluysa her yerde bu görünür.</summary>
    public string? CustomName { get; init; }
    public string? Model { get; init; }
    public DeviceKind Kind { get; init; }
    public string? KindReason { get; init; }
    public DeviceKind? CustomKind { get; init; }
    public bool IsSelf { get; init; }
    public bool IsGateway { get; init; }
    public bool Online { get; init; } = true;
    public DateTimeOffset LastSeen { get; init; }
    public PingStats? Ping { get; init; }
    public IReadOnlyList<string> Services { get; init; } = [];
}

/// <summary>Boştayken ölçülen gecikme, milisaniye.</summary>
public sealed record PingStats(double Median, double P90, double Jitter, int Sent, int Received, int Ttl);

/// <summary>Bir cihazın neye, hangi yolla bağlı olduğu.</summary>
public sealed record Link
{
    public required string DeviceId { get; init; }
    public string? ParentId { get; init; }
    public Certainty ParentCertainty { get; init; }
    public Medium Medium { get; init; }
    public Certainty MediumCertainty { get; init; }
    /// <summary>"2.4", "5" ya da "6". Bilinmiyorsa boş.</summary>
    public string? Band { get; init; }
    public string? Port { get; init; }
    public string? Ssid { get; init; }
    /// <summary>Cihazın ya da modemin bildirdiği bağlantı hızı (Mbps). Ölçüm değildir.</summary>
    public double? LinkRateDown { get; init; }
    public double? LinkRateUp { get; init; }
    public int? SignalDbm { get; init; }
    public IReadOnlyList<string> Reasons { get; init; } = [];
}

/// <summary>Ölçüm yöntemleri, en doğrusu başta. Sıra karşılaştırmada kullanılır.</summary>
public enum MeasureMethod
{
    /// <summary>İki uçta da program: ham TCP.</summary>
    Tcp,
    /// <summary>Bir uç tarayıcı: WebSocket üstünden.</summary>
    Browser,
    /// <summary>İki uç da tarayıcı: WebRTC veri kanalı.</summary>
    WebRtc,
    /// <summary>Karşı uçta hiçbir şey yok: ping yükü. Gerçek hızın alt sınırıdır.</summary>
    PingLoad,
}

public sealed record Measurement
{
    public required string Id { get; init; }
    /// <summary>Ölçümü başlatan uç.</summary>
    public required string FromId { get; init; }
    public required string ToId { get; init; }
    public MeasureMethod Method { get; init; }
    /// <summary>From ucundan To ucuna giden akış, Mbps.</summary>
    public double? ForwardMbps { get; init; }
    /// <summary>To ucundan From ucuna gelen akış, Mbps.</summary>
    public double? BackwardMbps { get; init; }
    /// <summary>Gösterilen hız, ping yankısının gidişiyle dönüşünün toplamıdır (bkz. Echo). Diske yazılan ölçümde hep yanlıştır.</summary>
    public bool Summed { get; init; }
    public double? IdleMs { get; init; }
    public double? LoadedMs { get; init; }
    public double? LossPercent { get; init; }
    public DateTimeOffset At { get; init; }
    public string? Error { get; init; }
    public string? Note { get; init; }
}

/// <summary>Bir bilgisayarın kendi ağ kartından okuduğu bağlantı bilgisi.</summary>
public sealed record AdapterInfo
{
    public string Name { get; init; } = "";
    /// <summary>Kartın üreticisi ve modeli, işletim sisteminin bildiği adla.</summary>
    public string? Model { get; init; }
    /// <summary>Kartın desteklediği en yeni Wi-Fi: 4 (n), 5 (ac), 6 (ax), 7 (be). Bağlantı bundan hızlı olamaz.</summary>
    public int? WifiGeneration { get; init; }
    public string? Mac { get; init; }
    public Medium Medium { get; init; }
    public double? LinkRateDown { get; init; }
    public double? LinkRateUp { get; init; }
    public string? Ssid { get; init; }
    public string? Bssid { get; init; }
    public string? Band { get; init; }
    public int? Channel { get; init; }
    public int? SignalDbm { get; init; }
    /// <summary>Windows konum izni kapalı olduğu için Wi-Fi ayrıntısı okunamadı.</summary>
    public bool LocationBlocked { get; init; }
}
