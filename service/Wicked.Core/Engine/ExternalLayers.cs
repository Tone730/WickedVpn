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
    public async Task<string> WarpStatusAsync(CancellationToken cancellationToken)
    {
        var exe = FindWarpCli();
        if (exe is null) return "not-installed";
        try
        {
            var output = await RunCaptureAsync(exe, "status", TimeSpan.FromSeconds(5), cancellationToken);
            return ParseWarpStatus(output);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning("warp-cli status failed: {ExceptionType}", ex.GetType().Name);
            return "unknown";
        }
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

    public string StartTor()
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
            File.WriteAllText(torrc, string.Join("\n",
                "# Wicked VPN generated torrc - client only, never a relay/exit",
                "ClientOnly 1",
                "SocksPort 127.0.0.1:9050",
                "DNSPort 127.0.0.1:9053",
                "AutomapHostsOnResolve 1",
                "VirtualAddrNetworkIPv4 10.192.0.0/10",
                "SafeLogging 1",
                $"DataDirectory {dataDir}",
                ""));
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
