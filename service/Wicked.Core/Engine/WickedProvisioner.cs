using System.Diagnostics;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace Wicked.Core.Engine;

/// <summary>
/// v0.6.2 auto-provisioning: CONNECT talks to John's own Wicked backend —
/// no manual config file for John or customers.
/// Security model:
///  - The WireGuard keypair is generated IN THIS SERVICE with bundled
///    wg.exe. The private key never reaches the UI, the backend, or disk
///    outside the DPAPI vault + WireGuard's own protected store.
///  - Only the PUBLIC key + account number go to the backend, over HTTPS
///    only (plain HTTP refused — the account number is the credential).
///  - Backend gates on account + active plan, rate-limits provisioning,
///    registers the peer; the server applies it on its 10s sync.
///  - Backend returns a config TEMPLATE with a private-key placeholder;
///    this service fills it locally, vaults it, connects, and Connected
///    still requires a real handshake (engine proof).
///  - Account number is vaulted DPAPI (service-only) so next CONNECT is
///    one tap; the UI only learns whether one is saved.
/// </summary>
public static class WickedProvisioner
{
    // John's IONOS server via sslip.io hostname so Let's Encrypt (Caddy)
    // gives a real cert with no domain purchase. Backend :8080 stays
    // loopback-only behind Caddy; never expose account numbers over HTTP.
    public const string DefaultBackendUrl = "https://74-208-225-26.sslip.io";

    public sealed class ProvisionException(string code, string message) : Exception(message)
    {
        public string Code { get; } = code;
    }

    public static async Task<string> ProvisionConfigAsync(
        string accountNumber, string? backendUrl, CancellationToken ct)
    {
        var digits = new string(accountNumber.Where(char.IsDigit).ToArray());
        if (digits.Length != 16)
            throw new ProvisionException("ACCOUNT_INVALID",
                "Account number must be 16 digits.");
        var baseUrl = string.IsNullOrWhiteSpace(backendUrl) ? DefaultBackendUrl : backendUrl.TrimEnd('/');
        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri) || uri.Scheme != "https")
            throw new ProvisionException("BACKEND_NOT_HTTPS",
                "Backend must be HTTPS — account numbers are never sent over plain HTTP.");

        var (privateKey, publicKey) = await GenerateKeyPairAsync(ct);
        using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(45) };
        http.DefaultRequestHeaders.UserAgent.ParseAdd("WickedVPN/0.6.2");
        var deviceId = DeviceId();
        HttpResponseMessage res;
        try
        {
            res = await http.PostAsJsonAsync(baseUrl + "/account/connect",
                new { accountNumber = digits, deviceId, clientPublicKey = publicKey }, ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            throw new ProvisionException("BACKEND_UNREACHABLE",
                "Wicked server did not answer. Check internet, then retry.");
        }
        using (res)
        {
            var text = await res.Content.ReadAsStringAsync(ct);
            JsonDocument doc;
            try { doc = JsonDocument.Parse(text); }
            catch { throw new ProvisionException("BACKEND_BAD_RESPONSE",
                "Wicked server sent an unreadable reply. Nothing connected."); }
            using (doc)
            {
                var root = doc.RootElement;
                var ok = root.TryGetProperty("ok", out var okEl) && okEl.ValueKind == JsonValueKind.True;
                if (!ok)
                {
                    var err = root.TryGetProperty("error", out var e) ? e.GetString() ?? "" : "";
                    var code = err.Contains("pending", StringComparison.OrdinalIgnoreCase) ? "ACCOUNT_PENDING"
                        : err.Contains("plan", StringComparison.OrdinalIgnoreCase) ? "NO_PLAN"
                        : err.Contains("not found", StringComparison.OrdinalIgnoreCase) ? "ACCOUNT_NOT_FOUND"
                        : err.Contains("denied", StringComparison.OrdinalIgnoreCase) ? "ACCOUNT_DENIED"
                        : (int)res.StatusCode == 429 ? "RATE_LIMITED" : "PROVISION_REFUSED";
                    // Backend error text is plain and secret-free by design.
                    throw new ProvisionException(code,
                        string.IsNullOrWhiteSpace(err) ? "Server refused provisioning." : err);
                }
                var template = root.TryGetProperty("config", out var c) ? c.GetString() ?? "" : "";
                if (!template.Contains("__WICKED_PRIVATE_KEY__"))
                    throw new ProvisionException("BACKEND_BAD_RESPONSE",
                        "Server config had no key placeholder — refusing.");
                var config = template.Replace("__WICKED_PRIVATE_KEY__", privateKey);
                try { WireGuardConfig.ParseAndValidate(config); }
                catch (Exception vex) { throw new ProvisionException("BACKEND_BAD_CONFIG",
                    "Server config invalid: " + vex.Message); }
                return config;
            }
        }
    }

    private static string DeviceId()
    {
        // Stable per-PC id derived from machine name hash — raw name never sent.
        var hash = System.Security.Cryptography.SHA256.HashData(
            Encoding.UTF8.GetBytes("wicked-device|" + Environment.MachineName));
        return "dev-" + Convert.ToHexString(hash)[..18].ToLowerInvariant();
    }

    private static async Task<(string PrivateKey, string PublicKey)> GenerateKeyPairAsync(CancellationToken ct)
    {
        var wg = FindWgExe() ?? throw new ProvisionException("ENGINE_NOT_READY",
            "Bundled wg.exe not found — reinstall the current EXE.");
        var priv = (await RunCaptureAsync(wg, ["genkey"], null, ct)).Trim();
        var pub = (await RunCaptureAsync(wg, ["pubkey"], priv + "\n", ct)).Trim();
        if (priv.Length != 44 || pub.Length != 44)
            throw new ProvisionException("ENGINE_NOT_READY", "Key generation failed.");
        return (priv, pub);
    }

    private static string? FindWgExe()
    {
        if (!OperatingSystem.IsWindows()) return null;
        var bundled = Path.Combine(AppContext.BaseDirectory, "wireguard", "wg.exe");
        if (File.Exists(bundled)) return bundled;
        var pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        var path = Path.Combine(pf, "WireGuard", "wg.exe");
        return File.Exists(path) ? path : null;
    }

    private static async Task<string> RunCaptureAsync(
        string exe, string[] args, string? stdin, CancellationToken ct)
    {
        var psi = new ProcessStartInfo { FileName = exe, UseShellExecute = false,
            CreateNoWindow = true, RedirectStandardOutput = true,
            RedirectStandardError = true, RedirectStandardInput = stdin is not null };
        foreach (var a in args) psi.ArgumentList.Add(a);
        using var process = Process.Start(psi)
            ?? throw new ProvisionException("ENGINE_NOT_READY", "Failed to start wg.exe.");
        if (stdin is not null) { await process.StandardInput.WriteAsync(stdin); process.StandardInput.Close(); }
        var stdout = process.StandardOutput.ReadToEndAsync(CancellationToken.None);
        _ = process.StandardError.ReadToEndAsync(CancellationToken.None);
        await process.WaitForExitAsync(ct);
        return await stdout;
    }
}
