using System.Text.Json;
using System.Text.Json.Serialization;
using AgHaritasi.Core;
using AgHaritasi.Core.Readers;
using AgHaritasi.Core.Topology;

namespace AgHaritasi.App;

// ---- Merkez ile katılan cihazlar arasında ----

public enum Job { TcpListen, TcpConnect, WsListen, WsConnect, Rtc, Ping, Cancel }

/// <summary>Merkezin bir cihaza verdiği tek ölçüm işi.</summary>
public sealed record Order
{
    public required int No { get; init; }
    public required Job Job { get; init; }
    public string? Ip { get; init; }
    public int Port { get; init; }
    public string? Token { get; init; }
    /// <summary>Bu uç veriyi yollayan mı, alan mı? Hızı hep alan uç sayar.</summary>
    public bool Send { get; init; }
    public double Seconds { get; init; }
    /// <summary>WebRTC'de teklifi hazırlayan uç.</summary>
    public bool Offer { get; init; }
}

public sealed record OrderResult
{
    public int No { get; init; }
    public double? Mbps { get; init; }
    public double? IdleMs { get; init; }
    public double? LoadedMs { get; init; }
    public double? LossPercent { get; init; }
    public string? Note { get; init; }
    public string? Error { get; init; }
}

public enum PeerKind { Self, Program, Browser }

public sealed record PeerHello
{
    public PeerKind Kind { get; init; }
    public string? Name { get; init; }
    public string? UserAgent { get; init; }
    public string? Version { get; init; }
    public int HttpPort { get; init; }
    public int TcpPort { get; init; }
    public bool Rtc { get; init; }
    public AdapterInfo? Adapter { get; init; }
}

/// <summary>Katılan cihazla konuşmanın zarfı. Her iletide tek alan dolu olur.</summary>
public sealed record PeerMessage
{
    public PeerHello? Hello { get; init; }
    public PeerWelcome? Welcome { get; init; }
    public Order? Order { get; init; }
    public int? Ready { get; init; }
    public OrderResult? Result { get; init; }
    public PeerLive? Live { get; init; }
    public RtcSignal? Rtc { get; init; }
    public string? Refused { get; init; }
}

public sealed record PeerWelcome(string DeviceId, string Name, string HubName);
public sealed record PeerLive(int No, double Mbps);
public sealed record RtcSignal(int No, string? Sdp, string? Type, string? Candidate, string? Mid);

/// <summary>Bilgisayarda çalışan küçük programın kendi penceresinde gösterdiği durum.</summary>
public sealed record AgentStatus(bool Connected, string Hub, string? Name, double? LiveMbps, string? Error);

// ---- Arayüz ----

public sealed record UiCommand
{
    public required string Do { get; init; }
    public string? Id { get; init; }
    public string? To { get; init; }
    public string? Text { get; init; }
    public string? User { get; init; }
    public string? Password { get; init; }
    public bool Remember { get; init; }
    public Medium? Medium { get; init; }
    public string? Band { get; init; }
    public DeviceKind? Kind { get; init; }
    public Settings? Settings { get; init; }
}

public sealed record UiMessage
{
    public Snapshot? State { get; init; }
    public TestLive? Live { get; init; }
    public UiReply? Reply { get; init; }
}

public sealed record UiReply(string Do, bool Ok, string Message);
public sealed record TestLive(string FromId, string ToId, bool Forward, double Mbps);

public sealed record Settings
{
    public bool Auto { get; init; } = true;
    /// <summary>Uygulama açıkken ölçümün kaç dakikada bir yineleneceği. 0: yineleme.</summary>
    public int RepeatMinutes { get; init; }
    public string? NetworkId { get; init; }
}

public sealed record NetworkChoice(string Id, string Name, string Cidr, bool Wifi);
public sealed record PeerView(string DeviceId, PeerKind Kind, string Name, bool CanDirect);
public sealed record ScanView(string Phase, int Step, int Steps);
public sealed record TestView(string FromId, string ToId, MeasureMethod Method, bool Forward);
public sealed record PairError(string FromId, string ToId, string Error);

public sealed record RouterView
{
    public string? ReaderId { get; init; }
    public string? ReaderName { get; init; }
    public LoginNeed Need { get; init; }
    public string? Hint { get; init; }
    public bool Remembered { get; init; }
    public string? User { get; init; }
    public bool CanRemember { get; init; }
    public bool Busy { get; init; }
    public string? Source { get; init; }
    public DateTimeOffset? ReadAt { get; init; }
    public int Matched { get; init; }
    public string? Address { get; init; }
}

public sealed record Snapshot
{
    public required string Version { get; init; }
    public string? Problem { get; init; }
    public string? NetworkId { get; init; }
    public string? Cidr { get; init; }
    public AdapterInfo? Adapter { get; init; }
    public IReadOnlyList<NetworkChoice> Networks { get; init; } = [];
    public ScanView? Scan { get; init; }
    public DateTimeOffset? ScannedAt { get; init; }
    public IReadOnlyList<Device> Devices { get; init; } = [];
    public IReadOnlyList<Link> Links { get; init; } = [];
    public IReadOnlyList<ExtraNode> Extras { get; init; } = [];
    public IReadOnlyList<LinkSpeed> Speeds { get; init; } = [];
    public IReadOnlyList<Measurement> Measurements { get; init; } = [];
    public IReadOnlyList<PeerView> Peers { get; init; } = [];
    public TestView? Test { get; init; }
    public int TestsLeft { get; init; }
    public int TestsDone { get; init; }
    public DateTimeOffset? NextRepeat { get; init; }
    public required Settings Settings { get; init; }
    public required RouterView Router { get; init; }
    public string? JoinUrl { get; init; }
    public bool HasAgentDownload { get; init; }
    public bool IsWindows { get; init; }
    public bool FirewallOpened { get; init; }
}

/// <summary>Ağ başına diskte tutulanlar. Dosya yalnızca bu bilgisayarda durur.</summary>
public sealed record NetworkFile
{
    public Dictionary<string, string> Names { get; init; } = [];
    public Dictionary<string, DeviceKind> Kinds { get; init; } = [];
    public Dictionary<string, ManualLink> Links { get; init; } = [];
    public List<Measurement> Measurements { get; init; } = [];
    public List<Device> Known { get; init; } = [];
    public List<RouterTable> Tables { get; init; } = [];
    public DateTimeOffset? TableAt { get; init; }
    public string? RouterUser { get; init; }
    public string? RouterSecret { get; init; }
}

public sealed record InstanceFile(int Pid, int Port, string Key);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, UseStringEnumConverter = true, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull, NumberHandling = JsonNumberHandling.AllowNamedFloatingPointLiterals)]
[JsonSerializable(typeof(PeerMessage))]
[JsonSerializable(typeof(UiCommand))]
[JsonSerializable(typeof(UiMessage))]
[JsonSerializable(typeof(AgentStatus))]
[JsonSerializable(typeof(Settings))]
[JsonSerializable(typeof(NetworkFile))]
[JsonSerializable(typeof(InstanceFile))]
public sealed partial class Json : JsonSerializerContext;
