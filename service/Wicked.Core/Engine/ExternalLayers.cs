using System.Diagnostics;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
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
public sealed class ExternalLayers(ILogger<ExternalLayers> logger) : IDisposable
{
    // Host shutdown must not orphan engine children or leave credential
    // config files behind.
    public void Dispose()
    {
        StopTor();
        StopOpenVpn();
        foreach (var kind in ProxyEngines.Keys) StopProxy(kind);
    }

    private readonly object _gate = new();
    private Process? _tor;
    private Process? _openVpn;
    private string _openVpnState = "stopped"; // stopped|starting|ready|faulted|not-bundled|invalid
    private string _awgState = "stopped";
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
        // v0.5.4: every official-app path in the Connect chooser. Fixed
        // Program Files locations only (never PATH); not-found can also
        // mean a portable/per-user install — UI wording says exactly that.
        var apps = new (string Id, string[] Relatives)[]
        {
            ("psiphon", new[] { Path.Combine("Psiphon", "psiphon.exe"), "psiphon.exe" }),
            ("lantern", new[] { Path.Combine("Lantern", "lantern.exe"), Path.Combine("Lantern", "Lantern.exe") }),
            ("proton", new[] { Path.Combine("Proton", "VPN", "ProtonVPN.exe"), Path.Combine("Proton VPN", "ProtonVPN.exe") }),
            ("windscribe", new[] { Path.Combine("Windscribe", "Windscribe.exe") }),
            ("tunnelbear", new[] { Path.Combine("TunnelBear", "TunnelBear.exe") }),
            ("privado", new[] { Path.Combine("PrivadoVPN", "PrivadoVPN.exe") }),
            ("amnezia", new[] { Path.Combine("AmneziaVPN", "AmneziaVPN.exe") }),
            ("urnetwork", new[] { Path.Combine("URnetwork", "URnetwork.exe"), Path.Combine("URnetwork", "urnetwork.exe") }),
            ("outline", new[] { Path.Combine("Outline", "Outline.exe") }),
            ("tailscale", new[] { Path.Combine("Tailscale", "tailscale.exe") }),
            ("netbird", new[] { Path.Combine("NetBird", "netbird.exe") }),
            ("zerotier", new[] { Path.Combine("ZeroTier", "One", "zerotier-one_x64.exe"), Path.Combine("ZeroTier", "zerotier_desktop_ui.exe") }),
            ("softether", new[] { Path.Combine("SoftEther VPN Client", "vpncmgr.exe") }),
            ("i2p", new[] { Path.Combine("i2p", "i2psvc.exe"), Path.Combine("I2P", "i2psvc.exe") }),
        };
        return string.Join(",", apps.Select(a => $"{a.Id}:{Check(a.Relatives)}"));
    }

    // ---- Bundled engines (pinned in CI, beside the service) -------------
    public static string EnginesStatus()
    {
        var dir = Path.Combine(AppContext.BaseDirectory, "engines");
        string Has(string file) => File.Exists(Path.Combine(dir, file)) ? "bundled" : "missing";
        return $"shadowsocks:{Has("sslocal.exe")},xray:{Has("xray.exe")},hysteria:{Has("hysteria.exe")}," +
               $"wstunnel:{Has("wstunnel.exe")},chisel:{Has("chisel.exe")},dnscrypt:{Has("dnscrypt-proxy.exe")}," +
               $"openvpn:{Has(Path.Combine("openvpn", "openvpn.exe"))},amneziawg:{Has(Path.Combine("amneziawg", "amneziawg.exe"))}";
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


    // ---- OpenVPN (bundled official openvpn.exe, WinTun, script hooks off) -
    public string StartOpenVpn(string? config)
    {
        lock (_gate)
        {
            if (_openVpn is { HasExited: false }) return _openVpnState;
            var exe = Path.Combine(AppContext.BaseDirectory, "engines", "openvpn", "openvpn.exe");
            if (!File.Exists(exe)) { _openVpnState = "not-bundled"; return _openVpnState; }
            var text = config ?? string.Empty;
            // Mirror src/lib/methods2.ts: refuse script/plugin hooks + TAP/DCO
            // (drivers we do not install); require remote + CA.
            if (text.Length is 0 or > 12000 ||
                Regex.IsMatch(text, @"^\s*(up|down|plugin|script-security|management)\b", RegexOptions.Multiline) ||
                Regex.IsMatch(text, @"^\s*windows-driver\s+(tap-windows6|ovpn-dco)", RegexOptions.Multiline) ||
                !Regex.IsMatch(text, @"^\s*remote\s+[a-zA-Z0-9.-]+\s+\d{1,5}", RegexOptions.Multiline) ||
                !(text.Contains("<ca>") || Regex.IsMatch(text, @"^\s*ca\s+\S+", RegexOptions.Multiline)))
            { _openVpnState = "invalid"; return _openVpnState; }
            var dir = Path.Combine(Environment.GetFolderPath(
                Environment.SpecialFolder.CommonApplicationData), "WickedVpn", "openvpn");
            Directory.CreateDirectory(dir);
            var confPath = Path.Combine(dir, "client.ovpn");
            var final = text.TrimEnd() + "\nwindows-driver wintun\n";
            File.WriteAllText(confPath, final);
            var start = new ProcessStartInfo(exe)
            {
                UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardOutput = true, RedirectStandardError = true,
                WorkingDirectory = Path.GetDirectoryName(exe)!,
            };
            start.ArgumentList.Add("--config"); start.ArgumentList.Add(confPath);
            start.ArgumentList.Add("--script-security"); start.ArgumentList.Add("0");
            start.ArgumentList.Add("--verb"); start.ArgumentList.Add("3");
            _openVpnState = "starting";
            _openVpn = Process.Start(start);
            if (_openVpn is null) { _openVpnState = "faulted"; return _openVpnState; }
            _openVpn.OutputDataReceived += (_, e) => OnOpenVpnLog(e.Data);
            _openVpn.ErrorDataReceived += (_, e) => OnOpenVpnLog(e.Data);
            _openVpn.BeginOutputReadLine(); _openVpn.BeginErrorReadLine();
            logger.LogInformation("Bundled openvpn.exe started (WinTun, script-security 0).");
            return _openVpnState;
        }
    }
    private void OnOpenVpnLog(string? line)
    {
        if (string.IsNullOrEmpty(line)) return;
        lock (_gate)
        {
            if (line.Contains("Initialization Sequence Completed")) _openVpnState = "ready";
            else if (line.Contains("AUTH_FAILED") || line.Contains("TLS Error")) _openVpnState = "faulted";
        }
    }
    public string OpenVpnStatus()
    {
        lock (_gate)
        {
            if (_openVpn is { HasExited: true } && _openVpnState is "starting" or "ready")
                _openVpnState = "faulted";
            return _openVpnState;
        }
    }
    public string StopOpenVpn()
    {
        lock (_gate)
        {
            try { if (_openVpn is { HasExited: false }) _openVpn.Kill(entireProcessTree: true); }
            catch (Exception ex) { logger.LogWarning("openvpn stop failed: {ExceptionType}", ex.GetType().Name); }
            _openVpn?.Dispose(); _openVpn = null; _openVpnState = "stopped";
            try
            {
                var conf = Path.Combine(Environment.GetFolderPath(
                    Environment.SpecialFolder.CommonApplicationData), "WickedVpn", "openvpn", "client.ovpn");
                if (File.Exists(conf)) File.Delete(conf);
            } catch { /* best effort: config may hold keys, retry next stop */ }
            return _openVpnState;
        }
    }

    // ---- AmneziaWG (bundled official amneziawg.exe tunnel service) -------
    public async Task<string> StartAmneziaAsync(string? config, CancellationToken cancellationToken)
    {
        var exe = Path.Combine(AppContext.BaseDirectory, "engines", "amneziawg", "amneziawg.exe");
        if (!File.Exists(exe)) { lock (_gate) _awgState = "not-bundled"; return "not-bundled"; }
        var text = config ?? string.Empty;
        if (text.Length is 0 or > 8192 ||
            Regex.IsMatch(text, @"^\s*(PreUp|PostUp|PreDown|PostDown)\s*=", RegexOptions.Multiline) ||
            !text.Contains("[Interface]") || !text.Contains("[Peer]") ||
            !Regex.IsMatch(text, @"^\s*Endpoint\s*=\s*\S+:\d{1,5}", RegexOptions.Multiline))
        { lock (_gate) _awgState = "invalid"; return "invalid"; }
        var dir = Path.Combine(Environment.GetFolderPath(
            Environment.SpecialFolder.CommonApplicationData), "WickedVpn", "amneziawg");
        Directory.CreateDirectory(dir);
        var confPath = Path.Combine(dir, "WickedAWG.conf");
        await File.WriteAllTextAsync(confPath, text, cancellationToken);
        try
        {
            await RunCaptureAsync(exe, $"/installtunnelservice \"{confPath}\"",
                TimeSpan.FromSeconds(30), cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning("amneziawg install failed: {ExceptionType}", ex.GetType().Name);
            lock (_gate) _awgState = "faulted"; return "faulted";
        }
        // v0.8.7: config stays while the tunnel service is installed —
        // it reads the file at startup (same bug fixed for WireGuard in
        // v0.8.0). Deleted on stop, after uninstall.
        lock (_gate) _awgState = "starting";
        return await AmneziaStatusAsync(cancellationToken);
    }
    public async Task<string> AmneziaStatusAsync(CancellationToken cancellationToken)
    {
        var awg = Path.Combine(AppContext.BaseDirectory, "engines", "amneziawg", "awg.exe");
        if (!File.Exists(awg)) return "not-bundled";
        try
        {
            var output = await RunCaptureAsync(awg, "show WickedAWG latest-handshakes",
                TimeSpan.FromSeconds(5), cancellationToken);
            // Ready only with a real nonzero handshake timestamp.
            var ready = output.Split('\n').Any(l =>
            {
                var parts = l.Trim().Split('\t', ' ');
                return parts.Length >= 2 && long.TryParse(parts[^1], out var ts) && ts > 0;
            });
            lock (_gate) _awgState = ready ? "ready" : (_awgState == "stopped" ? "stopped" : "starting");
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            lock (_gate) { if (_awgState != "stopped") _awgState = "faulted"; }
        }
        lock (_gate) return _awgState;
    }
    public async Task<string> StopAmneziaAsync(CancellationToken cancellationToken)
    {
        var exe = Path.Combine(AppContext.BaseDirectory, "engines", "amneziawg", "amneziawg.exe");
        if (File.Exists(exe))
        {
            try { await RunCaptureAsync(exe, "/uninstalltunnelservice WickedAWG",
                TimeSpan.FromSeconds(30), cancellationToken); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            { logger.LogWarning("amneziawg uninstall failed: {ExceptionType}", ex.GetType().Name); }
        }
        try
        {
            var conf = Path.Combine(Environment.GetFolderPath(
                Environment.SpecialFolder.CommonApplicationData),
                "WickedVpn", "amneziawg", "WickedAWG.conf");
            if (File.Exists(conf)) File.Delete(conf);
        }
        catch { /* retry next stop */ }
        lock (_gate) _awgState = "stopped";
        return "stopped";
    }

    // ---- IKEv2 / SSTP (Windows native RAS, fixed PowerShell) -------------
    // LayerConfig JSON: {"kind":"ikev2|sstp","host":..,"username":..,"password":..}
    // Password crosses the ACL'd pipe only; never logged/stored/echoed.
    public async Task<string> NativeConnectAsync(string? layerConfig, CancellationToken cancellationToken)
    {
        string kind, host, username, password;
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(layerConfig ?? "{}");
            var r = doc.RootElement;
            kind = r.GetProperty("kind").GetString() ?? "";
            host = r.GetProperty("host").GetString() ?? "";
            username = r.GetProperty("username").GetString() ?? "";
            password = r.GetProperty("password").GetString() ?? "";
        }
        catch { return "invalid"; }
        if (!ValidNative(kind, host, username, password)) return "invalid";
        var name = kind == "ikev2" ? "WickedIKEv2" : "WickedSSTP";
        var tunnel = kind == "ikev2" ? "Ikev2" : "Sstp";
        // All values validated above; single-quote escape as belt-and-braces.
        static string Q(string v) => "'" + v.Replace("'", "''") + "'";
        var script =
            $"$ErrorActionPreference='Stop';" +
            $"if (Get-VpnConnection -Name {Q(name)} -ErrorAction SilentlyContinue) " +
            $"{{ Set-VpnConnection -Name {Q(name)} -ServerAddress {Q(host)} -TunnelType {tunnel} -EncryptionLevel Required -Force }} " +
            $"else {{ Add-VpnConnection -Name {Q(name)} -ServerAddress {Q(host)} -TunnelType {tunnel} -EncryptionLevel Required -AuthenticationMethod Eap -RememberCredential:$false -Force }};" +
            $"$out = rasdial {Q(name)} {Q(username)} $env:WICKED_NATIVE_PW 2>&1 | Out-String;" +
            $"if ($out -match 'Successfully connected') {{ 'connected' }} else {{ 'faulted' }}";
        try
        {
            var output = await RunPowerShellAsync(script, TimeSpan.FromSeconds(60), cancellationToken, password);
            return output.Contains("connected") && !output.Contains("faulted") ? "connected" : "faulted";
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning("native VPN connect failed: {ExceptionType}", ex.GetType().Name);
            return "faulted";
        }
    }
    public async Task<string> NativeStatusAsync(string? kind, CancellationToken cancellationToken)
    {
        if (kind is not ("ikev2" or "sstp")) return "invalid";
        var name = kind == "ikev2" ? "WickedIKEv2" : "WickedSSTP";
        try
        {
            var output = await RunPowerShellAsync(
                $"(Get-VpnConnection -Name '{name}' -ErrorAction SilentlyContinue).ConnectionStatus",
                TimeSpan.FromSeconds(15), cancellationToken);
            var s = output.Trim().ToLowerInvariant();
            return s is "connected" or "disconnected" or "connecting" ? s : "disconnected";
        }
        catch (Exception ex) when (ex is not OperationCanceledException) { return "faulted"; }
    }
    public async Task<string> NativeDisconnectAsync(string? kind, CancellationToken cancellationToken)
    {
        if (kind is not ("ikev2" or "sstp")) return "invalid";
        var name = kind == "ikev2" ? "WickedIKEv2" : "WickedSSTP";
        try
        {
            await RunPowerShellAsync($"rasdial '{name}' /disconnect 2>&1 | Out-Null; 'disconnected'",
                TimeSpan.FromSeconds(30), cancellationToken);
            return await NativeStatusAsync(kind, cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException) { return "faulted"; }
    }
    private static bool ValidNative(string kind, string host, string username, string password) =>
        kind is "ikev2" or "sstp" &&
        Regex.IsMatch(host, @"^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$") && host.Contains('.') &&
        Regex.IsMatch(username, @"^[^\s'""`$;|&<>]{1,128}$") &&
        password.Length is >= 1 and <= 256;
    private static Task<string> RunPowerShellAsync(string script, TimeSpan timeout,
        CancellationToken cancellationToken, string? passwordEnv = null)
    {
        // Fixed system PowerShell path, never PATH. Password (if any) rides
        // the child environment, never the command line / process list.
        var exe = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),
            "WindowsPowerShell", "v1.0", "powershell.exe");
        return RunCaptureAsync(exe,
            $"-NoProfile -NonInteractive -ExecutionPolicy Bypass -Command \"{script.Replace("\"", "\\\"")}\"",
            timeout, cancellationToken, passwordEnv);
    }

    // ---- Proxy engines (v0.5.5): Shadowsocks / Xray / Hysteria2 ---------
    // Bundled pinned binaries beside the service (engines/). Each exposes
    // a local SOCKS5 proxy — NOT a full-device VPN. "ready" only after
    // the local SOCKS5 port answers a real greeting; protected only
    // counts after the UI IP-move health check. Config files hold
    // credentials: written under ProgramData, deleted on stop, never
    // logged or echoed. Mirrors src/lib/methods3.ts validation.
    private readonly Dictionary<string, Process?> _proxy = new()
    { ["shadowsocks"] = null, ["xray"] = null, ["hysteria"] = null,
      ["wstunnel"] = null, ["chisel"] = null, ["dnscrypt"] = null };
    private readonly Dictionary<string, string> _proxyState = new()
    { ["shadowsocks"] = "stopped", ["xray"] = "stopped", ["hysteria"] = "stopped",
      ["wstunnel"] = "stopped", ["chisel"] = "stopped", ["dnscrypt"] = "stopped" };
    private static readonly Dictionary<string, (string Exe, int Socks)> ProxyEngines = new()
    {
        ["shadowsocks"] = ("sslocal.exe", 1080),
        ["xray"] = ("xray.exe", 10808),
        ["hysteria"] = ("hysteria.exe", 10809),
        // v0.5.6 relays (own server) + encrypted DNS. dnscrypt port is DNS.
        ["wstunnel"] = ("wstunnel.exe", 10812),
        ["chisel"] = ("chisel.exe", 10813),
        ["dnscrypt"] = ("dnscrypt-proxy.exe", 5353),
    };
    private static string ProxyDir(string kind) => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
        "WickedVpn", "proxy-" + kind);

    public async Task<string> StartProxyAsync(string? layerConfig, CancellationToken cancellationToken)
    {
        string kind, uri;
        try
        {
            using var doc = JsonDocument.Parse(layerConfig ?? "{}");
            kind = doc.RootElement.GetProperty("kind").GetString() ?? "";
            uri = doc.RootElement.GetProperty("uri").GetString() ?? "";
        }
        catch { return "invalid"; }
        if (!ProxyEngines.TryGetValue(kind, out var engine)) return "invalid";
        lock (_gate)
        {
            if (_proxy[kind] is { HasExited: false }) return _proxyState[kind];
        }
        var exe = Path.Combine(AppContext.BaseDirectory, "engines", engine.Exe);
        if (!File.Exists(exe)) { lock (_gate) _proxyState[kind] = "not-bundled"; return "not-bundled"; }
        // Relay kinds validate the server URI; dnscrypt builds its toml.
        string? configText = kind switch
        {
            "shadowsocks" => BuildSsLocalConfig(uri),
            "xray" => BuildXrayConfig(uri),
            "hysteria" => BuildHysteriaYaml(uri),
            "dnscrypt" => BuildDnscryptToml(uri),
            "wstunnel" => ParseWstunnel(uri) is null ? null : "",
            _ => ParseChisel(uri) is null ? null : "",
        };
        if (configText is null) { lock (_gate) _proxyState[kind] = "invalid"; return "invalid"; }
        var dir = ProxyDir(kind);
        Directory.CreateDirectory(dir);
        var confName = kind == "hysteria" ? "client.yaml" : kind == "dnscrypt" ? "dnscrypt-proxy.toml" : "config.json";
        var confPath = Path.Combine(dir, confName);
        await File.WriteAllTextAsync(confPath, configText, cancellationToken);
        var start = new ProcessStartInfo(exe)
        {
            UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true,
            WorkingDirectory = Path.GetDirectoryName(exe)!,
        };
        if (kind == "shadowsocks") { start.ArgumentList.Add("-c"); start.ArgumentList.Add(confPath); }
        else if (kind == "xray") { start.ArgumentList.Add("run"); start.ArgumentList.Add("-config"); start.ArgumentList.Add(confPath); }
        else if (kind == "hysteria") { start.ArgumentList.Add("client"); start.ArgumentList.Add("-c"); start.ArgumentList.Add(confPath); }
        else if (kind == "dnscrypt") { start.ArgumentList.Add("-config"); start.ArgumentList.Add(confPath); }
        else if (kind == "wstunnel")
        {
            var w = ParseWstunnel(uri)!;
            start.ArgumentList.Add("client");
            start.ArgumentList.Add("-L"); start.ArgumentList.Add($"socks5://127.0.0.1:{engine.Socks}");
            if (w.Value.Prefix is not null) { start.ArgumentList.Add("-P"); start.ArgumentList.Add(w.Value.Prefix); }
            start.ArgumentList.Add(w.Value.Url);
        }
        else // chisel: auth rides argv (local process list) — warned in UI/docs
        {
            var c = ParseChisel(uri)!;
            start.ArgumentList.Add("client");
            if (c.Value.Auth is not null) { start.ArgumentList.Add("--auth"); start.ArgumentList.Add(c.Value.Auth); }
            start.ArgumentList.Add(c.Value.Url);
            start.ArgumentList.Add($"{engine.Socks}:socks");
        }
        Process? process;
        lock (_gate)
        {
            _proxyState[kind] = "starting";
            process = Process.Start(start);
            _proxy[kind] = process;
        }
        if (process is null) { lock (_gate) _proxyState[kind] = "faulted"; return "faulted"; }
        process.OutputDataReceived += (_, _) => { };
        process.ErrorDataReceived += (_, _) => { };
        process.BeginOutputReadLine(); process.BeginErrorReadLine();
        logger.LogInformation("Bundled {Kind} proxy engine started (SOCKS5 127.0.0.1:{Port}).", kind, engine.Socks);
        // Ready only when the local SOCKS5 greeting is answered.
        for (var i = 0; i < 40 && !cancellationToken.IsCancellationRequested; i++)
        {
            if (process.HasExited) break;
            if (await (kind == "dnscrypt" ? ProbeTcpAsync(engine.Socks, cancellationToken) : ProbeSocksAsync(engine.Socks, cancellationToken)))
            {
                lock (_gate) _proxyState[kind] = "ready";
                return "ready";
            }
            await Task.Delay(250, cancellationToken);
        }
        lock (_gate) _proxyState[kind] = process.HasExited ? "faulted" : "starting";
        lock (_gate) return _proxyState[kind];
    }

    public async Task<string> ProxyStatusAsync(string? kind, CancellationToken cancellationToken)
    {
        if (kind is null || !ProxyEngines.TryGetValue(kind, out var engine)) return "invalid";
        Process? process;
        lock (_gate) process = _proxy[kind];
        if (process is { HasExited: true })
        {
            lock (_gate) { if (_proxyState[kind] is "starting" or "ready") _proxyState[kind] = "faulted"; }
        }
        else if (process is not null && await (kind == "dnscrypt" ? ProbeTcpAsync(engine.Socks, cancellationToken) : ProbeSocksAsync(engine.Socks, cancellationToken)))
        {
            lock (_gate) _proxyState[kind] = "ready";
        }
        lock (_gate) return _proxyState[kind];
    }

    public string StopProxy(string? kind)
    {
        if (kind is null || !ProxyEngines.ContainsKey(kind)) return "invalid";
        lock (_gate)
        {
            try { if (_proxy[kind] is { HasExited: false }) _proxy[kind]!.Kill(entireProcessTree: true); }
            catch (Exception ex) { logger.LogWarning("{Kind} stop failed: {ExceptionType}", kind, ex.GetType().Name); }
            _proxy[kind]?.Dispose(); _proxy[kind] = null; _proxyState[kind] = "stopped";
        }
        try
        {
            var dir = ProxyDir(kind);
            foreach (var f in new[] { "config.json", "client.yaml", "dnscrypt-proxy.toml", "public-resolvers.md" })
            {
                var p = Path.Combine(dir, f);
                if (File.Exists(p)) File.Delete(p);
            }
        }
        catch { /* best effort: config may hold credentials, retry next stop */ }
        return "stopped";
    }


    // v0.5.6 relay validators (mirror src/lib/methods4.ts). Own server only.
    private static (string Url, string? Prefix)? ParseWstunnel(string uri)
    {
        var m = Regex.Match((uri ?? string.Empty).Trim(),
            @"^wss://([a-zA-Z0-9.-]+)(?::(\d{1,5}))?(?:/[^\s?#]*)?(?:\?([^#]*))?$", RegexOptions.IgnoreCase);
        if (!m.Success) return null;
        var port = m.Groups[2].Success ? int.Parse(m.Groups[2].Value) : 443;
        if (!ValidHostPort(m.Groups[1].Value, port)) return null;
        string? prefix = null;
        foreach (var part in (m.Groups[3].Success ? m.Groups[3].Value : "").Split('&'))
            if (part.StartsWith("prefix=")) prefix = Uri.UnescapeDataString(part[7..]);
        if (prefix is not null && !Regex.IsMatch(prefix, @"^[A-Za-z0-9._-]{1,64}$")) return null;
        return ($"wss://{m.Groups[1].Value}:{port}", prefix);
    }
    private static (string Url, string? Auth)? ParseChisel(string uri)
    {
        var m = Regex.Match((uri ?? string.Empty).Trim(),
            @"^https://(?:([^:@/\s]+):([^@/\s]+)@)?([a-zA-Z0-9.-]+)(?::(\d{1,5}))?/?$", RegexOptions.IgnoreCase);
        if (!m.Success) return null;
        var port = m.Groups[4].Success ? int.Parse(m.Groups[4].Value) : 443;
        if (!ValidHostPort(m.Groups[3].Value, port)) return null;
        string? auth = null;
        if (m.Groups[1].Success)
        {
            var pass = Uri.UnescapeDataString(m.Groups[2].Value);
            if (pass.Length < 8) return null;
            auth = $"{Uri.UnescapeDataString(m.Groups[1].Value)}:{pass}";
        }
        return ($"https://{m.Groups[3].Value}:{port}", auth);
    }
    private static string? BuildDnscryptToml(string uri)
    {
        var allowed = new[] { "quad9-dnscrypt-ip4-filter-pri", "cloudflare", "adguard-dns-doh", "mullvad-doh" };
        var picked = (uri ?? string.Empty).Split(',')
            .Select(x => x.Trim()).Where(x => allowed.Contains(x)).Distinct().ToArray();
        if (picked.Length == 0) picked = ["quad9-dnscrypt-ip4-filter-pri", "cloudflare"];
        var names = string.Join(", ", picked.Select(x => $"'{x}'"));
        return "# Wicked VPN generated dnscrypt-proxy.toml (v0.5.6)\n" +
            $"server_names = [{names}]\nlisten_addresses = ['127.0.0.1:5353']\n" +
            "ipv4_servers = true\nipv6_servers = false\ndnscrypt_servers = true\ndoh_servers = true\n" +
            "require_dnssec = true\nrequire_nolog = true\nrequire_nofilter = false\n" +
            "cache = true\ncache_size = 4096\n[sources]\n  [sources.'public-resolvers']\n" +
            "  urls = ['https://raw.githubusercontent.com/DNSCrypt/dnscrypt-resolvers/master/v3/public-resolvers.md', 'https://download.dnscrypt.info/resolvers-list/v3/public-resolvers.md']\n" +
            "  cache_file = 'public-resolvers.md'\n" +
            "  minisign_key = 'RWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3'\n" +
            "  refresh_delay = 72\n";
    }
    private static async Task<bool> ProbeTcpAsync(int port, CancellationToken cancellationToken)
    {
        try
        {
            using var client = new TcpClient();
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(2));
            await client.ConnectAsync("127.0.0.1", port, cts.Token);
            return client.Connected;
        }
        catch { return false; }
    }

    // SOCKS5 greeting probe: 05 01 00 -> expect 05 xx. Proves the local
    // proxy is listening; does NOT prove the remote server works.
    private static async Task<bool> ProbeSocksAsync(int port, CancellationToken cancellationToken)
    {
        try
        {
            using var client = new TcpClient();
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(2));
            await client.ConnectAsync("127.0.0.1", port, cts.Token);
            var stream = client.GetStream();
            await stream.WriteAsync(new byte[] { 0x05, 0x01, 0x00 }, cts.Token);
            var buf = new byte[2];
            var read = await stream.ReadAsync(buf, cts.Token);
            return read == 2 && buf[0] == 0x05 && buf[1] != 0xFF;
        }
        catch { return false; }
    }

    private static readonly string[] SsMethods =
        ["aes-256-gcm", "aes-128-gcm", "chacha20-ietf-poly1305",
         "2022-blake3-aes-256-gcm", "2022-blake3-chacha20-poly1305"];
    private static string? B64Decode(string s)
    {
        try
        {
            var norm = s.Replace('-', '+').Replace('_', '/');
            norm += new string('=', (4 - norm.Length % 4) % 4);
            return Encoding.UTF8.GetString(Convert.FromBase64String(norm));
        }
        catch { return null; }
    }
    private static bool ValidHostPort(string host, int port) =>
        port is >= 1 and <= 65535 &&
        Regex.IsMatch(host, @"^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$");

    // Returns sslocal config JSON or null (invalid/refused). Never echoes.
    private static string? BuildSsLocalConfig(string uri)
    {
        var t = (uri ?? string.Empty).Trim();
        string method, password, host; int port;
        var m = Regex.Match(t, @"^ss://([^@/?#]+)@([a-zA-Z0-9.-]+):(\d{1,5})(/[^#]*)?(?:#.*)?$",
            RegexOptions.IgnoreCase);
        if (!m.Success)
        {
            var legacy = Regex.Match(t, @"^ss://([A-Za-z0-9+/=_-]+)(?:#.*)?$", RegexOptions.IgnoreCase);
            var inner = legacy.Success ? B64Decode(legacy.Groups[1].Value) : null;
            var im = inner is null ? null : Regex.Match(inner, @"^([^:]+):(.+)@([a-zA-Z0-9.-]+):(\d{1,5})$");
            if (im is not { Success: true }) return null;
            method = im.Groups[1].Value; password = im.Groups[2].Value;
            host = im.Groups[3].Value; port = int.Parse(im.Groups[4].Value);
        }
        else
        {
            host = m.Groups[2].Value; port = int.Parse(m.Groups[3].Value);
            var query = m.Groups[4].Value.Contains('?')
                ? m.Groups[4].Value[(m.Groups[4].Value.IndexOf('?') + 1)..] : "";
            if (query.Contains("plugin=")) return null; // plugin not bundled; refuse, don't ignore
            var userinfo = m.Groups[1].Value;
            if (userinfo.Contains(':'))
            {
                var sep = userinfo.IndexOf(':');
                method = Uri.UnescapeDataString(userinfo[..sep]);
                password = Uri.UnescapeDataString(userinfo[(sep + 1)..]);
            }
            else
            {
                var creds = B64Decode(userinfo);
                var sep = creds?.IndexOf(':') ?? -1;
                if (creds is null || sep <= 0) return null;
                method = creds[..sep]; password = creds[(sep + 1)..];
            }
        }
        if (!SsMethods.Contains(method) || password.Length == 0 || !ValidHostPort(host, port))
            return null;
        return JsonSerializer.Serialize(new Dictionary<string, object>
        {
            ["server"] = host, ["server_port"] = port, ["password"] = password,
            ["method"] = method, ["local_address"] = "127.0.0.1", ["local_port"] = 1080,
            ["mode"] = "tcp_and_udp", ["timeout"] = 300,
        });
    }

    // Returns Xray client config JSON or null. vless/vmess/trojan.
    private static string? BuildXrayConfig(string uri)
    {
        var t = (uri ?? string.Empty).Trim();
        string protocol, host, security, network;
        int port;
        var user = new Dictionary<string, object>();
        string? sni = null, pbk = null, sid = null, fp = null, path = null, hostHeader = null, serviceName = null;
        if (t.StartsWith("vmess://", StringComparison.OrdinalIgnoreCase))
        {
            var json = B64Decode(t[8..].Split('#')[0]);
            if (json is null) return null;
            try
            {
                using var doc = JsonDocument.Parse(json);
                var r = doc.RootElement;
                string G(string k) => r.TryGetProperty(k, out var v) ? v.ToString() : "";
                protocol = "vmess"; host = G("add"); port = int.TryParse(G("port"), out var p) ? p : 0;
                var uuid = G("id");
                if (!Regex.IsMatch(uuid, @"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", RegexOptions.IgnoreCase))
                    return null;
                network = (G("net") is { Length: > 0 } n ? n : "tcp").ToLowerInvariant();
                security = G("tls").Equals("tls", StringComparison.OrdinalIgnoreCase) ? "tls" : "none";
                sni = G("sni") is { Length: > 0 } s ? s : null;
                path = G("path") is { Length: > 0 } pa ? pa : null;
                hostHeader = G("host") is { Length: > 0 } h ? h : null;
                serviceName = path;
                user["id"] = uuid;
                user["alterId"] = int.TryParse(G("aid"), out var aid) ? aid : 0;
                user["security"] = G("scy") is { Length: > 0 } sc ? sc : "auto";
            }
            catch { return null; }
        }
        else
        {
            var m = Regex.Match(t, @"^(vless|trojan)://([^@]+)@([a-zA-Z0-9.-]+):(\d{1,5})(?:\?([^#]*))?(?:#.*)?$",
                RegexOptions.IgnoreCase);
            if (!m.Success) return null;
            protocol = m.Groups[1].Value.ToLowerInvariant();
            var cred = Uri.UnescapeDataString(m.Groups[2].Value);
            host = m.Groups[3].Value; port = int.Parse(m.Groups[4].Value);
            var q = System.Web.HttpUtility.ParseQueryString(m.Groups[5].Value);
            if (q["allowInsecure"] == "1" || q["insecure"] == "1") return null;
            security = (q["security"] ?? (protocol == "trojan" ? "tls" : "none")).ToLowerInvariant();
            network = (q["type"] ?? "tcp").ToLowerInvariant();
            sni = q["sni"] ?? q["peer"]; pbk = q["pbk"]; sid = q["sid"]; fp = q["fp"];
            path = q["path"]; hostHeader = q["host"]; serviceName = q["serviceName"];
            if (protocol == "vless")
            {
                if (!Regex.IsMatch(cred, @"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", RegexOptions.IgnoreCase))
                    return null;
                if (security == "none") return null; // unencrypted refused
                if (security == "reality" && string.IsNullOrEmpty(pbk)) return null;
                user["id"] = cred; user["encryption"] = "none";
                if (!string.IsNullOrEmpty(q["flow"])) user["flow"] = q["flow"]!;
            }
            else
            {
                if (cred.Length < 8) return null;
                user["password"] = cred;
            }
        }
        if (!ValidHostPort(host, port)) return null;
        if (network is not ("tcp" or "ws" or "grpc" or "httpupgrade" or "xhttp")) return null;
        var stream = new Dictionary<string, object> { ["network"] = network, ["security"] = security };
        if (security == "tls")
            stream["tlsSettings"] = new Dictionary<string, object>
            { ["serverName"] = sni ?? host, ["fingerprint"] = fp ?? "chrome" };
        if (security == "reality")
            stream["realitySettings"] = new Dictionary<string, object>
            { ["serverName"] = sni ?? host, ["publicKey"] = pbk ?? "", ["shortId"] = sid ?? "", ["fingerprint"] = fp ?? "chrome" };
        if (network is "ws" or "httpupgrade" or "xhttp")
            stream[network + "Settings"] = new Dictionary<string, object>
            { ["path"] = path ?? "/", ["host"] = hostHeader ?? sni ?? host };
        if (network == "grpc")
            stream["grpcSettings"] = new Dictionary<string, object> { ["serviceName"] = serviceName ?? "" };
        var outbound = new Dictionary<string, object>
        {
            ["protocol"] = protocol, ["tag"] = "proxy", ["streamSettings"] = stream,
            ["settings"] = protocol == "trojan"
                ? new Dictionary<string, object>
                  { ["servers"] = new[] { new Dictionary<string, object>
                    { ["address"] = host, ["port"] = port, ["password"] = user["password"] } } }
                : new Dictionary<string, object>
                  { ["vnext"] = new[] { new Dictionary<string, object>
                    { ["address"] = host, ["port"] = port, ["users"] = new[] { user } } } },
        };
        return JsonSerializer.Serialize(new Dictionary<string, object>
        {
            ["log"] = new Dictionary<string, object> { ["loglevel"] = "warning" },
            ["inbounds"] = new object[]
            {
                new Dictionary<string, object> { ["tag"] = "socks-in", ["listen"] = "127.0.0.1",
                    ["port"] = 10808, ["protocol"] = "socks",
                    ["settings"] = new Dictionary<string, object> { ["udp"] = true } },
                new Dictionary<string, object> { ["tag"] = "http-in", ["listen"] = "127.0.0.1",
                    ["port"] = 10810, ["protocol"] = "http" },
            },
            ["outbounds"] = new object[]
            {
                outbound,
                new Dictionary<string, object> { ["protocol"] = "freedom", ["tag"] = "direct" },
            },
        });
    }

    // Returns Hysteria2 client YAML or null. insecure=1 refused.
    private static string? BuildHysteriaYaml(string uri)
    {
        var t = (uri ?? string.Empty).Trim();
        var m = Regex.Match(t, @"^(?:hysteria2|hy2)://([^@]+)@([a-zA-Z0-9.-]+):(\d{1,5})(?:\?([^#]*))?(?:#.*)?$",
            RegexOptions.IgnoreCase);
        if (!m.Success) return null;
        var password = Uri.UnescapeDataString(m.Groups[1].Value);
        var host = m.Groups[2].Value; var port = int.Parse(m.Groups[3].Value);
        if (password.Length < 8 || !ValidHostPort(host, port)) return null;
        var q = System.Web.HttpUtility.ParseQueryString(m.Groups[4].Value);
        if (q["insecure"] == "1") return null;
        if (!string.IsNullOrEmpty(q["obfs"]) && q["obfs"] != "salamander") return null;
        var mport = q["mport"]; // port hopping range, e.g. 20000-30000
        if (!string.IsNullOrEmpty(mport) &&
            !Regex.IsMatch(mport, @"^\d{1,5}(-\d{1,5})?(,\d{1,5}(-\d{1,5})?)*$")) return null;
        var sb = new StringBuilder();
        sb.AppendLine($"server: {host}:{(string.IsNullOrEmpty(mport) ? port.ToString() : mport)}");
        sb.AppendLine($"auth: {JsonSerializer.Serialize(password)}");
        sb.AppendLine("tls:");
        sb.AppendLine($"  sni: {q["sni"] ?? host}");
        sb.AppendLine("  insecure: false");
        if (q["obfs"] == "salamander" && !string.IsNullOrEmpty(q["obfs-password"]))
        {
            sb.AppendLine("obfs:");
            sb.AppendLine("  type: salamander");
            sb.AppendLine("  salamander:");
            sb.AppendLine($"    password: {JsonSerializer.Serialize(q["obfs-password"])}");
        }
        sb.AppendLine("socks5:");
        sb.AppendLine("  listen: 127.0.0.1:10809");
        sb.AppendLine("http:");
        sb.AppendLine("  listen: 127.0.0.1:10811");
        return sb.ToString();
    }

    private static async Task<string> RunCaptureAsync(
        string exe, string arguments, TimeSpan timeout, CancellationToken cancellationToken,
        string? passwordEnv = null)
    {
        var start = new ProcessStartInfo(exe, arguments)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        if (passwordEnv is not null) start.Environment["WICKED_NATIVE_PW"] = passwordEnv;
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
