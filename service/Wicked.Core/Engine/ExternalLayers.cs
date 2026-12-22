using System.Diagnostics;
using Microsoft.Extensions.Logging;

namespace Wicked.Core.Engine;

/// <summary>
/// v0.4.0 external IP-hiding layers, service side.
///
/// WARP: detection only, against the official Cloudflare client binary in
/// its fixed Program Files location (never PATH, which a user-writable
/// directory could shadow). Wicked never bundles, impersonates or resells
/// WARP; Cloudflare terms prohibit providing a VPN service on its network.
///
/// Tor: launches the BUNDLED official tor.exe (Tor Expert Bundle, pinned
/// version + SHA-256 verified in CI, extracted to tor/ beside the service)
/// as a client only: SOCKS5 + DNS on loopback, never a relay/exit. Ready
/// is reported only after tor itself logs Bootstrapped 100% — never faked.
/// </summary>
public sealed class ExternalLayers(ILogger<ExternalLayers> logger)
{
    private readonly object _gate = new();
    private Process? _tor;
    private int _bootstrapPercent;
    private string _torState = "stopped"; // stopped|starting|ready|faulted|not-bundled

    public string TorState { get { lock (_gate) return _torState; } }
    public int TorBootstrapPercent { get { lock (_gate) return _bootstrapPercent; } }

    // ---- WARP (official client detection) --------------------------------
    public static string? FindWarpCli()
    {
        foreach (var root in new[]
        {
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
        })
        {
            if (string.IsNullOrEmpty(root)) continue;
            var candidate = Path.Combine(root, "Cloudflare", "Cloudflare WARP", "warp-cli.exe");
            if (File.Exists(candidate)) return candidate;
        }
        return null;
    }

    /// <summary>Returns connected|disconnected|connecting|not-installed|unknown.</summary>
    public Task<string> WarpStatusAsync(CancellationToken cancellationToken) =>
        WarpCommandAsync("status", cancellationToken);

    // v0.4.2: ask the OFFICIAL client to connect/disconnect, then report
    // only what warp-cli status actually says afterwards (never faked).
    public Task<string> WarpConnectAsync(CancellationToken cancellationToken) =>
        WarpCommandAsync("connect", cancellationToken);
    public Task<string> WarpDisconnectAsync(CancellationToken cancellationToken) =>
        WarpCommandAsync("disconnect", cancellationToken);

    private async Task<string> WarpCommandAsync(string command, CancellationToken cancellationToken)
    {
        // Fixed allowlist only; caller text never reaches the process.
        if (command is not ("status" or "connect" or "disconnect")) return "unknown";
        var exe = FindWarpCli();
        if (exe is null) return "not-installed";
        try
        {
            var output = await RunCaptureAsync(exe, command, TimeSpan.FromSeconds(15), cancellationToken);
            if (command == "status") return ParseWarpStatus(output);
            // Give the official client a moment, then read real state back.
            await Task.Delay(1500, cancellationToken);
            return ParseWarpStatus(
                await RunCaptureAsync(exe, "status", TimeSpan.FromSeconds(5), cancellationToken));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning("warp-cli {Command} failed: {ExceptionType}", command, ex.GetType().Name);
            return "unknown";
        }
    }

    // ---- Psiphon / Lantern detection (official apps, fixed paths) -------
    public static string DetectApps()
    {
        string Check(params string[] relatives)
        {
            foreach (var root in new[]
            {
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
            })
            {
                if (string.IsNullOrEmpty(root)) continue;
                foreach (var rel in relatives)
                    if (File.Exists(Path.Combine(root, rel))) return "installed";
            }
            return "not-found";
        }
        // No paths or user data leave the service, only installed/not-found.
        var psiphon = Check(Path.Combine("Psiphon", "psiphon.exe"), "psiphon.exe");
        var lantern = Check(Path.Combine("Lantern", "lantern.exe"), Path.Combine("Lantern", "Lantern.exe"));
        return $"psiphon:{psiphon},lantern:{lantern}";
    }

    // ---- Bundled engines (pinned in CI, beside the service) -------------
    public static string EnginesStatus()
    {
        var dir = Path.Combine(AppContext.BaseDirectory, "engines");
        string Has(string file) => File.Exists(Path.Combine(dir, file)) ? "bundled" : "missing";
        return $"shadowsocks:{Has("sslocal.exe")},xray:{Has("xray.exe")},hysteria:{Has("hysteria.exe")}";
    }

    public static string ParseWarpStatus(string output)
    {
        var s = (output ?? string.Empty).ToLowerInvariant();
        if (s.Contains("status update: connected") || (s.Contains("connected") && !s.Contains("disconnected")))
            return "connected";
        if (s.Contains("connecting")) return "connecting";
        if (s.Contains("disconnected")) return "disconnected";
        return "unknown";
    }

    // ---- Tor (bundled official tor.exe, client only) ----------------------
    public static string? FindBundledTor()
    {
        var baseDir = AppContext.BaseDirectory;
        foreach (var candidate in new[]
        {
            Path.Combine(baseDir, "tor", "tor.exe"),
            Path.Combine(baseDir, "tor.exe"),
        })
            if (File.Exists(candidate)) return candidate;
        return null;
    }

    public string StartTor(string? bridgeLines = null)
    {
        lock (_gate)
        {
            if (_tor is { HasExited: false }) return _torState;
            var exe = FindBundledTor();
            if (exe is null)
            {
                _torState = "not-bundled";
                return _torState;
            }
            var dataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                "WickedVpn", "tor");
            Directory.CreateDirectory(dataDir);
            var torrc = Path.Combine(dataDir, "torrc");
            // Client only, loopback only, never a relay/exit. Fixed content:
            // no caller input ever reaches this file.
            var lines = new List<string>
            {
                "# Wicked VPN generated torrc - client only, never a relay/exit",
                "ClientOnly 1",
                "SocksPort 127.0.0.1:9050",
                "DNSPort 127.0.0.1:9053",
                "AutomapHostsOnResolve 1",
                "VirtualAddrNetworkIPv4 10.192.0.0/10",
                "SafeLogging 1",
                $"DataDirectory {dataDir}",
            };
            // v0.4.2 bridges: strictly validated lines only; any bad line
            // refuses the whole start instead of writing it into torrc.
            var bridges = ValidateBridgeLines(bridgeLines);
            if (bridges is null) { _torState = "faulted"; return _torState; }
            if (bridges.Count > 0)
            {
                var transportsDir = Path.Combine(Path.GetDirectoryName(exe)!, "pluggable_transports");
                var transports = bridges.Select(b => b.Split(' ')[0].ToLowerInvariant()).Distinct().ToList();
                var lyrebird = transports.Where(t => t is "obfs4" or "webtunnel" or "meek_lite").ToList();
                if (lyrebird.Count > 0)
                    lines.Add($"ClientTransportPlugin {string.Join(",", lyrebird)} exec {Path.Combine(transportsDir, "lyrebird.exe")}");
                if (transports.Contains("snowflake"))
                    lines.Add($"ClientTransportPlugin snowflake exec {Path.Combine(transportsDir, "snowflake-client.exe")}");
                lines.Add("UseBridges 1");
                lines.AddRange(bridges.Select(b => $"Bridge {b}"));
            }
            lines.Add("");
            File.WriteAllText(torrc, string.Join("\n", lines));
            var start = new ProcessStartInfo(exe, $"-f \"{torrc}\"")
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                WorkingDirectory = Path.GetDirectoryName(exe)!,
            };
            _bootstrapPercent = 0;
            _torState = "starting";
            _tor = Process.Start(start);
            if (_tor is null)
            {
                _torState = "faulted";
                return _torState;
            }
            _tor.OutputDataReceived += (_, e) => OnTorLog(e.Data);
            _tor.ErrorDataReceived += (_, e) => OnTorLog(e.Data);
            _tor.BeginOutputReadLine();
            _tor.BeginErrorReadLine();
            logger.LogInformation("Bundled tor.exe started (client only, SOCKS 127.0.0.1:9050).");
            return _torState;
        }
    }

    // Returns validated bridge lines, empty for none, null if any line is
    // invalid/injection-shaped. Mirrors src/lib/engines.ts validation.
    public static List<string>? ValidateBridgeLines(string? text)
    {
        var result = new List<string>();
        if (string.IsNullOrWhiteSpace(text)) return result;
        var raw = text.Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0).ToList();
        if (raw.Count > 10) return null;
        foreach (var line in raw)
        {
            var s = line.StartsWith("Bridge ", StringComparison.OrdinalIgnoreCase) ? line[7..].Trim() : line;
            if (s.Length is 0 or > 1024) return null;
            if (s.Any(c => c is ';' or '"' or '\'' or '`' or '$' or '|' or '&' or '<' or '>' or '\r')) return null;
            var parts = s.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 2) return null;
            var transport = parts[0].ToLowerInvariant();
            if (transport is not ("obfs4" or "snowflake" or "webtunnel" or "meek_lite" or "vanilla")) return null;
            var addr = parts[1];
            var colon = addr.LastIndexOf(':');
            if (colon <= 0 || !int.TryParse(addr[(colon + 1)..], out var port) || port is < 1 or > 65535)
                return null;
            result.Add(s);
        }
        return result;
    }

    private void OnTorLog(string? line)
    {
        if (string.IsNullOrEmpty(line)) return;
        var marker = line.IndexOf("Bootstrapped ", StringComparison.Ordinal);
        if (marker < 0) return;
        var rest = line[(marker + "Bootstrapped ".Length)..];
        var pct = rest.Split('%')[0];
        if (!int.TryParse(pct, out var value)) return;
        lock (_gate)
        {
            _bootstrapPercent = Math.Clamp(value, 0, 100);
            if (_bootstrapPercent >= 100) _torState = "ready";
        }
    }

    public string StopTor()
    {
        lock (_gate)
        {
            try
            {
                if (_tor is { HasExited: false }) _tor.Kill(entireProcessTree: true);
            }
            catch (Exception ex)
            {
                logger.LogWarning("tor.exe stop failed: {ExceptionType}", ex.GetType().Name);
            }
            _tor?.Dispose();
            _tor = null;
            _bootstrapPercent = 0;
            _torState = "stopped";
            return _torState;
        }
    }

    public string TorStatus()
    {
        lock (_gate)
        {
            if (_tor is { HasExited: true } && _torState is "starting" or "ready")
                _torState = "faulted";
            return _torState;
        }
    }

    private static async Task<string> RunCaptureAsync(
        string exe, string arguments, TimeSpan timeout, CancellationToken cancellationToken)
    {
        var start = new ProcessStartInfo(exe, arguments)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        using var process = Process.Start(start)
            ?? throw new InvalidOperationException("process failed to start");
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        cts.CancelAfter(timeout);
        var stdout = process.StandardOutput.ReadToEndAsync(cts.Token);
        var stderr = process.StandardError.ReadToEndAsync(cts.Token);
        await process.WaitForExitAsync(cts.Token);
        return await stdout + "\n" + await stderr;
    }
}
