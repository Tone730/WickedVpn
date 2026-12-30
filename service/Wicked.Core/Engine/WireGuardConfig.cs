using System.Net;
using System.Net.Sockets;
using System.Numerics;

namespace Wicked.Core.Engine;

/// <summary>
/// Non-secret facts extracted from a validated WireGuard config. Keys and the
/// config text itself are never copied into this summary, so it is safe to
/// use for endpoint policy decisions (still do not log endpoint hosts).
/// </summary>
public sealed record WireGuardConfigSummary(
    string EndpointHost,
    ushort EndpointPort,
    bool HasIpv4DefaultRoute,
    bool HasIpv6DefaultRoute,
    int PeerCount);

/// <summary>
/// Strict, allowlist-based WireGuard (wg-quick style) config validation.
/// Anything unrecognized is rejected rather than passed through to
/// wireguard.exe: unknown keys, script hooks (PreUp/PostUp/...), duplicate
/// singleton keys, malformed keys/addresses/endpoints, and non-full-tunnel
/// configs all fail closed. This is a validator, not a general INI parser.
/// </summary>
public static class WireGuardConfig
{
    public const int MaxConfigCharacters = 8 * 1024;

    private static readonly HashSet<string> InterfaceKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "PrivateKey", "Address", "DNS", "MTU", "ListenPort"
    };

    private static readonly HashSet<string> PeerKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "PublicKey", "PresharedKey", "AllowedIPs", "Endpoint", "PersistentKeepalive"
    };

    public static WireGuardConfigSummary ParseAndValidate(string configText)
    {
        ArgumentNullException.ThrowIfNull(configText);
        if (configText.Length is 0 or > MaxConfigCharacters)
            throw Invalid("config size is outside the supported range");
        foreach (var character in configText)
        {
            if (char.IsControl(character) && character is not ('\r' or '\n' or '\t'))
                throw Invalid("config contains a control character");
        }

        string? section = null;
        var interfaceCount = 0;
        var peerCount = 0;
        var interfaceKeysSeen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var peerKeysSeen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var hasPrivateKey = false;
        var hasAddress = false;
        var peersWithPublicKey = 0;
        var peersWithAllowedIps = 0;
        var peersWithEndpoint = 0;
        string? endpointHost = null;
        ushort endpointPort = 0;
        // v0.8.10: coverage is the UNION of AllowedIPs intervals, split
        // routes included. TCP/LAN rewrites avoid literal /0s (WFP
        // block-untunneled rules) with splits like ::/1+8000::/1 and
        // near-full bypass sets; the old literal-::/0 requirement
        // rejected the app's own rewritten config on John's PC.
        var ipv4Intervals = new List<(BigInteger Start, BigInteger End)>();
        var ipv6Intervals = new List<(BigInteger Start, BigInteger End)>();

        foreach (var rawLine in configText.Split('\n'))
        {
            var line = StripComment(rawLine).Trim();
            if (line.Length == 0)
                continue;

            if (line.StartsWith('['))
            {
                if (!line.EndsWith(']') || line.Length < 3)
                    throw Invalid("malformed section header");
                var name = line[1..^1].Trim();
                if (string.Equals(name, "Interface", StringComparison.OrdinalIgnoreCase))
                {
                    interfaceCount++;
                    if (interfaceCount > 1)
                        throw Invalid("more than one [Interface] section");
                    section = "Interface";
                }
                else if (string.Equals(name, "Peer", StringComparison.OrdinalIgnoreCase))
                {
                    // Close out the previous peer before starting the next.
                    if (peerCount > 0 &&
                        (peersWithPublicKey != peerCount ||
                         peersWithAllowedIps != peerCount ||
                         peersWithEndpoint != peerCount))
                        throw Invalid("a [Peer] section is missing PublicKey, AllowedIPs or Endpoint");
                    peerCount++;
                    if (peerCount > 8)
                        throw Invalid("too many [Peer] sections");
                    peerKeysSeen.Clear();
                    section = "Peer";
                }
                else
                {
                    throw Invalid("unknown section");
                }
                continue;
            }

            if (section is null)
                throw Invalid("key outside any section");
            var separator = line.IndexOf('=');
            if (separator <= 0)
                throw Invalid("malformed key/value line");
            var key = line[..separator].Trim();
            var value = line[(separator + 1)..].Trim();
            if (key.Length == 0 || value.Length == 0)
                throw Invalid("empty key or value");

            var allowed = section == "Interface" ? InterfaceKeys : PeerKeys;
            if (!allowed.Contains(key))
            {
                // Covers PreUp/PostUp/PreDown/PostDown/SaveConfig/Table and
                // anything else: script execution hooks are never accepted
                // from a config handoff into an elevated service.
                throw Invalid($"key '{key}' is not allowed in [{section}]");
            }
            var seen = section == "Interface" ? interfaceKeysSeen : peerKeysSeen;
            if (!seen.Add(key))
                throw Invalid($"duplicate key '{key}'");

            switch (key.ToLowerInvariant())
            {
                case "privatekey":
                    ValidateWireGuardKey(value, "PrivateKey");
                    hasPrivateKey = true;
                    break;
                case "publickey":
                    ValidateWireGuardKey(value, "PublicKey");
                    peersWithPublicKey++;
                    break;
                case "presharedkey":
                    ValidateWireGuardKey(value, "PresharedKey");
                    break;
                case "address":
                    foreach (var item in SplitList(value))
                        ValidateCidr(item, "Address");
                    hasAddress = true;
                    break;
                case "allowedips":
                    foreach (var item in SplitList(value))
                    {
                        var (address, prefix) = ValidateCidr(item, "AllowedIPs");
                        var is6 = address.AddressFamily == AddressFamily.InterNetworkV6;
                        var bits = is6 ? 128 : 32;
                        var size = BigInteger.One << (bits - prefix);
                        var start = ToBigInteger(address) & ~(size - 1); // mask host bits
                        (is6 ? ipv6Intervals : ipv4Intervals).Add((start, start + size));
                    }
                    peersWithAllowedIps++;
                    break;
                case "dns":
                    foreach (var item in SplitList(value))
                    {
                        // IP literals only: a hostname here would need the
                        // very DNS resolution the kill switch must not leak.
                        if (!IPAddress.TryParse(item, out _))
                            throw Invalid("DNS entries must be IP addresses");
                    }
                    break;
                case "mtu":
                    if (!ushort.TryParse(value, out var mtu) || mtu is < 576 or > 9000)
                        throw Invalid("MTU is outside the supported range");
                    break;
                case "listenport":
                    if (!ushort.TryParse(value, out var listenPort) || listenPort == 0)
                        throw Invalid("ListenPort is invalid");
                    break;
                case "persistentkeepalive":
                    if (!ushort.TryParse(value, out var keepalive) || keepalive > 3600)
                        throw Invalid("PersistentKeepalive is outside the supported range");
                    break;
                case "endpoint":
                    // Exactly one endpoint is supported: the kill-switch
                    // gateway exception must be unambiguous. Multi-peer
                    // configs with several endpoints are rejected for now.
                    if (endpointHost is not null)
                        throw Invalid("more than one Endpoint is not supported yet");
                    (endpointHost, endpointPort) = ParseEndpoint(value);
                    peersWithEndpoint++;
                    break;
                default:
                    throw Invalid($"key '{key}' is not handled");
            }
        }

        if (interfaceCount != 1 || !hasPrivateKey || !hasAddress)
            throw Invalid("[Interface] must contain PrivateKey and Address");
        if (peerCount == 0 ||
            peersWithPublicKey != peerCount ||
            peersWithAllowedIps != peerCount ||
            peersWithEndpoint != peerCount ||
            endpointHost is null)
            throw Invalid("every [Peer] must contain PublicKey, AllowedIPs and Endpoint");
        var ipv4Fraction = UnionFraction(ipv4Intervals, 32);
        var hasIpv4DefaultRoute = ipv4Fraction >= 1.0;
        var hasIpv6DefaultRoute = UnionFraction(ipv6Intervals, 128) >= 1.0;
        // Generated bypass sets (LAN ranges or the single server /32
        // excluded for TCP mode) still cover >99% of IPv4 + full IPv6
        // (literal ::/0 or split ::/1+8000::/1).
        var bypassSet = hasIpv6DefaultRoute && ipv4Fraction >= 0.99;
        if (!hasIpv4DefaultRoute && !bypassSet)
        {
            // Wicked is a full-tunnel product: a split-tunnel config under a
            // block-all kill switch would either leak or break, so refuse it
            // explicitly instead of silently changing its meaning. IPv6
            // default route is optional; without it WFP blocks IPv6 egress.
            throw Invalid("AllowedIPs must cover all IPv4 (0.0.0.0/0 or split equivalent, full tunnel)");
        }

        return new WireGuardConfigSummary(
            endpointHost, endpointPort, hasIpv4DefaultRoute, hasIpv6DefaultRoute, peerCount);
    }

    /// <summary>
    /// Home-server variant: [Interface] needs PrivateKey/Address/ListenPort;
    /// peers need PublicKey + host-route AllowedIPs, no Endpoint (clients
    /// dial in). Same allowlist: script hooks and unknown keys fail closed.
    /// Returns (listenPort, peerCount); never copies keys out.
    /// </summary>
    public static (ushort ListenPort, int PeerCount) ParseAndValidateServer(string configText)
    {
        ArgumentNullException.ThrowIfNull(configText);
        if (configText.Length is 0 or > MaxConfigCharacters)
            throw Invalid("config size is outside the supported range");
        foreach (var character in configText)
            if (char.IsControl(character) && character is not ('\r' or '\n' or '\t'))
                throw Invalid("config contains a control character");
        string? section = null;
        var interfaceCount = 0; var peerCount = 0;
        var interfaceKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var peerKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var hasPrivateKey = false; var hasAddress = false; ushort listenPort = 0;
        var peersWithPublicKey = 0; var peersWithAllowedIps = 0;
        foreach (var rawLine in configText.Split('\n'))
        {
            var line = StripComment(rawLine).Trim();
            if (line.Length == 0) continue;
            if (line.StartsWith('['))
            {
                if (!line.EndsWith(']') || line.Length < 3) throw Invalid("malformed section header");
                var name = line[1..^1].Trim();
                if (string.Equals(name, "Interface", StringComparison.OrdinalIgnoreCase))
                { if (++interfaceCount > 1) throw Invalid("more than one [Interface] section"); section = "Interface"; }
                else if (string.Equals(name, "Peer", StringComparison.OrdinalIgnoreCase))
                {
                    if (peerCount > 0 && (peersWithPublicKey != peerCount || peersWithAllowedIps != peerCount))
                        throw Invalid("a [Peer] section is missing PublicKey or AllowedIPs");
                    if (++peerCount > 50) throw Invalid("too many [Peer] sections");
                    peerKeys.Clear(); section = "Peer";
                }
                else throw Invalid("unknown section");
                continue;
            }
            if (section is null) throw Invalid("key outside any section");
            var separator = line.IndexOf('=');
            if (separator <= 0) throw Invalid("malformed key/value line");
            var key = line[..separator].Trim(); var value = line[(separator + 1)..].Trim();
            if (key.Length == 0 || value.Length == 0) throw Invalid("empty key or value");
            var allowed = section == "Interface"
                ? new[] { "PrivateKey", "Address", "ListenPort", "MTU" }
                : new[] { "PublicKey", "PresharedKey", "AllowedIPs" };
            if (!allowed.Contains(key, StringComparer.OrdinalIgnoreCase))
                throw Invalid($"key '{key}' is not allowed in home-server [{section}]");
            if (!(section == "Interface" ? interfaceKeys : peerKeys).Add(key))
                throw Invalid($"duplicate key '{key}'");
            switch (key.ToLowerInvariant())
            {
                case "privatekey": ValidateWireGuardKey(value, "PrivateKey"); hasPrivateKey = true; break;
                case "publickey": ValidateWireGuardKey(value, "PublicKey"); peersWithPublicKey++; break;
                case "presharedkey": ValidateWireGuardKey(value, "PresharedKey"); break;
                case "address": foreach (var i in SplitList(value)) ValidateCidr(i, "Address"); hasAddress = true; break;
                case "allowedips":
                    foreach (var i in SplitList(value))
                    {
                        var (_, prefix) = ValidateCidr(i, "AllowedIPs");
                        if (prefix != 32) throw Invalid("home-server peer AllowedIPs must be a /32 host route");
                    }
                    peersWithAllowedIps++; break;
                case "listenport":
                    if (!ushort.TryParse(value, out listenPort) || listenPort == 0) throw Invalid("ListenPort is invalid");
                    break;
                case "mtu":
                    if (!ushort.TryParse(value, out var mtu) || mtu is < 576 or > 9000) throw Invalid("MTU is outside the supported range");
                    break;
            }
        }
        if (interfaceCount != 1 || !hasPrivateKey || !hasAddress || listenPort == 0)
            throw Invalid("home-server [Interface] must contain PrivateKey, Address and ListenPort");
        if (peerCount == 0 || peersWithPublicKey != peerCount || peersWithAllowedIps != peerCount)
            throw Invalid("every home-server [Peer] must contain PublicKey and AllowedIPs");
        return (listenPort, peerCount);
    }

    private static BigInteger ToBigInteger(IPAddress address)
    {
        BigInteger value = 0;
        foreach (var b in address.GetAddressBytes())
            value = (value << 8) | b;
        return value;
    }

    // Union coverage of CIDR intervals as a fraction of the address
    // space; overlapping entries cannot double-count toward full.
    private static double UnionFraction(List<(BigInteger Start, BigInteger End)> intervals, int bits)
    {
        if (intervals.Count == 0) return 0;
        intervals.Sort((x, y) => x.Start.CompareTo(y.Start));
        BigInteger covered = BigInteger.Zero;
        var (start, end) = intervals[0];
        foreach (var (a, b) in intervals.Skip(1))
        {
            if (a > end) { covered += end - start; start = a; end = b; }
            else if (b > end) end = b;
        }
        covered += end - start;
        return (double)covered / Math.Pow(2, bits);
    }

    private static string StripComment(string line)
    {
        // WireGuard configs use '#' comments; base64 keys never contain '#'.
        var index = line.IndexOf('#');
        return index >= 0 ? line[..index] : line;
    }

    private static IEnumerable<string> SplitList(string value)
    {
        foreach (var item in value.Split(','))
        {
            var trimmed = item.Trim();
            if (trimmed.Length == 0)
                throw Invalid("empty list entry");
            yield return trimmed;
        }
    }

    private static void ValidateWireGuardKey(string value, string keyName)
    {
        // WireGuard keys are 32 bytes, base64-encoded (44 chars with padding).
        Span<byte> decoded = stackalloc byte[32];
        if (!Convert.TryFromBase64String(value, decoded, out var written) || written != 32)
            throw Invalid($"{keyName} is not a valid WireGuard key");
    }

    private static (IPAddress Address, int Prefix) ValidateCidr(string value, string keyName)
    {
        var slash = value.LastIndexOf('/');
        if (slash <= 0 || slash == value.Length - 1)
            throw Invalid($"{keyName} entry is not CIDR notation");
        if (!IPAddress.TryParse(value[..slash], out var address) ||
            !int.TryParse(value[(slash + 1)..], out var prefix))
            throw Invalid($"{keyName} entry is not a valid CIDR range");
        var maxPrefix = address.AddressFamily == AddressFamily.InterNetworkV6 ? 128 : 32;
        if (address.AddressFamily is not (AddressFamily.InterNetwork or AddressFamily.InterNetworkV6) ||
            prefix < 0 || prefix > maxPrefix)
            throw Invalid($"{keyName} entry has an invalid prefix length");
        return (address, prefix);
    }

    private static (string Host, ushort Port) ParseEndpoint(string value)
    {
        string host;
        string portText;
        if (value.StartsWith('['))
        {
            var close = value.IndexOf(']');
            if (close <= 1 || close + 1 >= value.Length || value[close + 1] != ':')
                throw Invalid("Endpoint IPv6 literal must be [address]:port");
            host = value[1..close];
            portText = value[(close + 2)..];
            if (!IPAddress.TryParse(host, out var literal) ||
                literal.AddressFamily != AddressFamily.InterNetworkV6)
                throw Invalid("Endpoint IPv6 literal is invalid");
        }
        else
        {
            var colon = value.LastIndexOf(':');
            if (colon <= 0 || colon == value.Length - 1)
                throw Invalid("Endpoint must be host:port");
            host = value[..colon];
            portText = value[(colon + 1)..];
            if (host.Any(c => char.IsWhiteSpace(c) || char.IsControl(c) || c is '/' or '\\'))
                throw Invalid("Endpoint host is invalid");
        }
        if (!ushort.TryParse(portText, out var port) || port == 0)
            throw Invalid("Endpoint port is invalid");
        return (host, port);
    }

    private static ArgumentException Invalid(string detail) =>
        // Detail never includes config values (keys, endpoints) so the
        // message is safe to surface/log as a validation reason.
        new($"Invalid WireGuard config: {detail}.");
}
