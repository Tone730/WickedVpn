using System.Diagnostics;
using System.Text.RegularExpressions;

namespace Wicked.Core.Engine;

/// <summary>
/// v0.8.7 Advanced connection options (all OFF by default), applied to
/// the provisioned Wicked config in-service. Mirror of
/// src/lib/connection-options.ts — keep constants identical.
/// TCP fallback: bundled wstunnel client forwards local UDP 51821 over
/// wss://&lt;backend&gt;/wg-tcp to the server's WireGuard UDP 51820, for
/// networks that block UDP. Needs the v0.8.7 server update; without it
/// the handshake fails with the exact error, nothing silently falls back.
/// </summary>
public sealed record ConnectionOptions(
    bool TcpFallback, bool AdBlockDns, bool AllowLan, bool CompatMtu)
{
    public static readonly ConnectionOptions None = new(false, false, false, false);
    public const string AdBlockDnsServers = "94.140.14.14, 94.140.15.15";
    public const int CompatMtuValue = 1280;
    public const int TcpLocalPort = 51821;
    public const string TcpPrefix = "wg-tcp";
    public const string LanBypassAllowedIps =
        "0.0.0.0/5, 8.0.0.0/7, 11.0.0.0/8, 12.0.0.0/6, 16.0.0.0/4, 32.0.0.0/3, 64.0.0.0/2, 128.0.0.0/3, 160.0.0.0/5, 168.0.0.0/8, 169.0.0.0/9, 169.128.0.0/10, 169.192.0.0/11, 169.224.0.0/12, 169.240.0.0/13, 169.248.0.0/14, 169.252.0.0/15, 169.255.0.0/16, 170.0.0.0/7, 172.0.0.0/12, 172.32.0.0/11, 172.64.0.0/10, 172.128.0.0/9, 173.0.0.0/8, 174.0.0.0/7, 176.0.0.0/4, 192.0.0.0/9, 192.128.0.0/11, 192.160.0.0/13, 192.169.0.0/16, 192.170.0.0/15, 192.172.0.0/14, 192.176.0.0/12, 192.192.0.0/10, 193.0.0.0/8, 194.0.0.0/7, 196.0.0.0/6, 200.0.0.0/5, 208.0.0.0/4, 224.0.0.0/3, ::/0";

    // 0.0.0.0/0 (or the LAN bypass set) minus one /32.
    public static string AllowedIpsExcluding(string ip, string? baseSet)
    {
        static uint ToInt(string a) =>
            a.Split('.').Aggregate(0u, (n, x) => n * 256 + uint.Parse(x));
        static string ToIp(uint n) =>
            string.Join(".", new[] { 24, 16, 8, 0 }.Select(sh => (n >> sh) & 255));
        var target = ToInt(ip);
        var nets = new List<(uint Addr, int Prefix)>();
        if (baseSet is null) nets.Add((0u, 0));
        else foreach (var part in baseSet.Split(','))
        {
            var t = part.Trim();
            if (!t.Contains('.')) continue;
            var bits = t.Split('/');
            nets.Add((ToInt(bits[0]), int.Parse(bits[1])));
        }
        var outNets = new List<(uint, int)>();
        foreach (var (addr, prefix) in nets)
        {
            var size = 1UL << (32 - prefix);
            if (target < addr || target >= addr + size) { outNets.Add((addr, prefix)); continue; }
            var cur = (Addr: addr, Prefix: prefix);
            while (cur.Prefix < 32)
            {
                var half = 1u << (31 - cur.Prefix);
                var lower = (cur.Addr, cur.Prefix + 1);
                var upper = (cur.Addr + half, cur.Prefix + 1);
                if (target < upper.Item1) { outNets.Add(upper); cur = lower; }
                else { outNets.Add(lower); cur = upper; }
            }
        }
        return string.Join(", ", outNets.Select(n => ToIp(n.Item1) + "/" + n.Item2)) + ", ::/0";
    }

    public string Apply(string config)
    {
        var outConfig = config;
        if (AdBlockDns)
            outConfig = Regex.Replace(outConfig, @"^DNS\s*=.*$",
                "DNS = " + AdBlockDnsServers, RegexOptions.Multiline | RegexOptions.IgnoreCase);
        // TCP mode forces compat MTU: WS/TLS/TCP overhead stalls at 1420.
        if (CompatMtu || TcpFallback)
            outConfig = Regex.Replace(outConfig, @"^MTU\s*=.*$",
                "MTU = " + CompatMtuValue, RegexOptions.Multiline | RegexOptions.IgnoreCase);
        if (AllowLan && !TcpFallback)
            outConfig = Regex.Replace(outConfig, @"^AllowedIPs\s*=.*$",
                "AllowedIPs = " + LanBypassAllowedIps, RegexOptions.Multiline | RegexOptions.IgnoreCase);
        if (TcpFallback)
        {
            // Exclude the server /32 from AllowedIPs or wstunnel's own
            // TCP to the server routes into the tunnel it carries.
            var ep = Regex.Match(outConfig, @"^Endpoint\s*=\s*([0-9.]+):(\d+)",
                RegexOptions.Multiline | RegexOptions.IgnoreCase);
            if (ep.Success)
                outConfig = Regex.Replace(outConfig, @"^AllowedIPs\s*=.*$",
                    "AllowedIPs = " + AllowedIpsExcluding(ep.Groups[1].Value,
                        AllowLan ? LanBypassAllowedIps : null),
                    RegexOptions.Multiline | RegexOptions.IgnoreCase);
            outConfig = Regex.Replace(outConfig, @"^Endpoint\s*=.*$",
                "Endpoint = 127.0.0.1:" + TcpLocalPort, RegexOptions.Multiline | RegexOptions.IgnoreCase);
        }
        return outConfig;
    }
}

/// <summary>Owns the wstunnel client process for TCP fallback mode.</summary>
public sealed class TcpFallbackTunnel
{
    private Process? _process;
    private readonly object _gate = new();

    public void Start(string backendHost, int wireGuardPort = 51820)
    {
        lock (_gate)
        {
            StopLocked();
            var exe = Path.Combine(AppContext.BaseDirectory, "engines", "wstunnel.exe");
            if (!File.Exists(exe))
                throw new InvalidOperationException(
                    "TCP mode engine (wstunnel) is not bundled — reinstall the current EXE.");
            var start = new ProcessStartInfo(exe)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                WorkingDirectory = Path.GetDirectoryName(exe)!,
            };
            start.ArgumentList.Add("client");
            start.ArgumentList.Add("-L");
            start.ArgumentList.Add(
                "udp://127.0.0.1:" + ConnectionOptions.TcpLocalPort +
                ":127.0.0.1:" + wireGuardPort + "?timeout_sec=0");
            start.ArgumentList.Add("-P");
            start.ArgumentList.Add(ConnectionOptions.TcpPrefix);
            start.ArgumentList.Add("wss://" + backendHost);
            _process = Process.Start(start)
                ?? throw new InvalidOperationException("TCP mode engine failed to start.");
            _process.OutputDataReceived += (_, _) => { };
            _process.ErrorDataReceived += (_, _) => { };
            _process.BeginOutputReadLine();
            _process.BeginErrorReadLine();
        }
    }

    public void Stop()
    {
        lock (_gate) StopLocked();
    }

    private void StopLocked()
    {
        try
        {
            if (_process is { HasExited: false }) _process.Kill(entireProcessTree: true);
        }
        catch { /* best effort; disconnect must never hang on the relay */ }
        _process?.Dispose();
        _process = null;
    }
}
