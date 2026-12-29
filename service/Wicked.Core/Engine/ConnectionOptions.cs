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
        "0.0.0.0/5, 8.0.0.0/7, 11.0.0.0/8, 12.0.0.0/6, 16.0.0.0/4, 32.0.0.0/3, 64.0.0.0/2, 128.0.0.0/3, 160.0.0.0/5, 168.0.0.0/8, 169.0.0.0/9, 169.128.0.0/10, 169.192.0.0/11, 169.224.0.0/12, 169.240.0.0/13, 169.248.0.0/14, 169.252.0.0/15, 169.255.0.0/16, 170.0.0.0/7, 172.0.0.0/12, 172.32.0.0/11, 172.64.0.0/10, 172.128.0.0/9, 173.0.0.0/8, 174.0.0.0/7, 176.0.0.0/4, 192.0.0.0/9, 192.128.0.0/11, 192.160.0.0/13, 192.169.0.0/16, 192.170.0.0/15, 192.172.0.0/14, 192.176.0.0/12, 192.192.0.0/10, 193.0.0.0/8, 194.0.0.0/7, 196.0.0.0/6, 200.0.0.0/5, 208.0.0.0/4, 224.0.0.0/3, ::/1, 8000::/1";

    // 0.0.0.0/0 (or the LAN bypass set) minus one /32. IPv6 split
    // ::/1+8000::/1, never ::/0: literal ::/0 triggers WireGuard for
    // Windows block-untunneled WFP rules allowing only the Endpoint
    // (127.0.0.1 in TCP mode) out, blocking wstunnel's TCP to the
    // server -> handshake timeout (John's PC, 2026-12-29).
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
        return string.Join(", ", outNets.Select(n => ToIp(n.Item1) + "/" + n.Item2)) + ", ::/1, 8000::/1";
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
    private readonly Queue<string> _logTail = new();
    private readonly object _logGate = new();
    public string LogTail { get { lock (_logGate) return string.Join(" | ", _logTail); } }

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
            // Windows: system resolver (wstunnel help warns its own
            // resolver causes excessive DNS queries on Windows).
            start.ArgumentList.Add("--dns-resolver");
            start.ArgumentList.Add("system://0.0.0.0");
            start.ArgumentList.Add("wss://" + backendHost);
            // A stray HTTP(S)_PROXY in the service environment must not
            // hijack the relay's direct TCP 443 to our server.
            foreach (var k in new[] { "HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy" })
                start.Environment.Remove(k);
            lock (_logGate) _logTail.Clear();
            _process = Process.Start(start)
                ?? throw new InvalidOperationException("TCP mode engine failed to start.");
            void Capture(object _, DataReceivedEventArgs e)
            {
                if (string.IsNullOrWhiteSpace(e.Data)) return;
                var line = Regex.Replace(e.Data, @"\x1B\[[0-9;]*m", "").Trim();
                lock (_logGate) { _logTail.Enqueue(line); while (_logTail.Count > 4) _logTail.Dequeue(); }
            }
            _process.OutputDataReceived += Capture;
            _process.ErrorDataReceived += Capture;
            _process.BeginOutputReadLine();
            _process.BeginErrorReadLine();
            // Fail loud with the exact relay error instead of a generic
            // handshake timeout if wstunnel dies on startup.
            if (_process.WaitForExit(800))
                throw new InvalidOperationException(
                    "TCP mode engine exited at startup: " + LogTail);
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
