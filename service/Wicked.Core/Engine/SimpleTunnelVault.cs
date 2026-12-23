using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.Json;

namespace Wicked.Core.Engine;

/// <summary>
/// v0.5.9 Simple Connect: the saved tunnel (kind + config) lives ONLY here,
/// DPAPI machine-protected with a SYSTEM/Administrators DACL, same pattern
/// as the VpnHood access-key vault. The UI never receives the config back;
/// it only learns whether a tunnel is saved and its kind, so the big
/// CONNECT button can auto-connect without Settings digging or secrets
/// sitting in browser storage.
/// </summary>
public static class SimpleTunnelVault
{
    public static readonly string[] AllowedKinds =
        ["wireguard", "openvpn", "amnezia", "home-wireguard", "vpnhood", "tor", "warp"];
    private const int MaximumBytes = 48 * 1024;
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("WickedVPN|SimpleTunnel|v1");

    private static string SecretPath()
    {
        var root = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
        return Path.Combine(root, "WickedVPN", "Secrets", "simple-tunnel.dpapi");
    }

    private static readonly string[] ProxyKinds =
        ["shadowsocks", "xray", "hysteria", "wstunnel", "chisel", "dnscrypt"];
    public static bool IsAllowedKind(string kind) =>
        AllowedKinds.Contains(kind) ||
        (kind.StartsWith("proxy:", StringComparison.Ordinal) &&
         ProxyKinds.Contains(kind[6..]));

    public static void Save(string kind, string config)
    {
        if (!OperatingSystem.IsWindows())
            throw new PlatformNotSupportedException("DPAPI vault requires Windows.");
        if (!IsAllowedKind(kind) || Encoding.UTF8.GetByteCount(config) > MaximumBytes)
            throw new ArgumentException("Invalid saved tunnel.");
        var json = JsonSerializer.Serialize(new { kind, config });
        var clear = Encoding.UTF8.GetBytes(json);
        try
        {
            var path = SecretPath();
            var dir = Path.GetDirectoryName(path)!;
            Directory.CreateDirectory(Path.GetDirectoryName(dir)!);
            Directory.CreateDirectory(dir);
            ProtectDirectory(dir);
            var encrypted = ProtectedData.Protect(clear, Entropy, DataProtectionScope.LocalMachine);
            var tmp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            File.WriteAllBytes(tmp, encrypted);
            ProtectFile(tmp);
            File.Move(tmp, path, true);
        }
        finally { CryptographicOperations.ZeroMemory(clear); }
    }

    /// <summary>Returns (kind, config) or null. Service-internal only.</summary>
    public static (string Kind, string Config)? Load()
    {
        if (!OperatingSystem.IsWindows()) return null;
        try { return LoadInner(); } catch { return null; } // corrupt vault = no tunnel, never throw
    }
    private static (string Kind, string Config)? LoadInner()
    {
        var path = SecretPath();
        if (!File.Exists(path)) return null;
        var encrypted = File.ReadAllBytes(path);
        if (encrypted.Length is < 1 or > MaximumBytes + 4096) return null;
        var clear = ProtectedData.Unprotect(encrypted, Entropy, DataProtectionScope.LocalMachine);
        try
        {
            using var doc = JsonDocument.Parse(clear);
            var kind = doc.RootElement.GetProperty("kind").GetString() ?? "";
            var config = doc.RootElement.GetProperty("config").GetString() ?? "";
            return IsAllowedKind(kind) ? (kind, config) : null;
        }
        finally { CryptographicOperations.ZeroMemory(clear); }
    }

    public static string? SavedKind()
    {
        try { return Load()?.Kind; } catch { return null; }
    }

    public static void Forget()
    {
        var path = SecretPath();
        if (File.Exists(path)) File.Delete(path);
        var account = AccountPath();
        if (File.Exists(account)) File.Delete(account);
    }

    // v0.6.2: account number vault (DPAPI, service-only). UI learns only
    // whether one is saved, never the number itself after entry.
    private static string AccountPath()
    {
        var root = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
        return Path.Combine(root, "WickedVPN", "Secrets", "account.dpapi");
    }
    public static void SaveAccount(string digits)
    {
        if (!OperatingSystem.IsWindows())
            throw new PlatformNotSupportedException("DPAPI vault requires Windows.");
        if (digits.Length != 16 || !digits.All(char.IsDigit))
            throw new ArgumentException("Account number must be 16 digits.");
        var clear = Encoding.UTF8.GetBytes(digits);
        try
        {
            var path = AccountPath();
            var dir = Path.GetDirectoryName(path)!;
            Directory.CreateDirectory(Path.GetDirectoryName(dir)!);
            Directory.CreateDirectory(dir);
            ProtectDirectory(dir);
            var encrypted = ProtectedData.Protect(clear, Entropy, DataProtectionScope.LocalMachine);
            var tmp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            File.WriteAllBytes(tmp, encrypted);
            ProtectFile(tmp);
            File.Move(tmp, path, true);
        }
        finally { CryptographicOperations.ZeroMemory(clear); }
    }
    public static string? LoadAccount()
    {
        if (!OperatingSystem.IsWindows()) return null;
        try
        {
            var path = AccountPath();
            if (!File.Exists(path)) return null;
            var clear = ProtectedData.Unprotect(File.ReadAllBytes(path), Entropy,
                DataProtectionScope.LocalMachine);
            try
            {
                var digits = Encoding.UTF8.GetString(clear);
                return digits.Length == 16 && digits.All(char.IsDigit) ? digits : null;
            }
            finally { CryptographicOperations.ZeroMemory(clear); }
        }
        catch { return null; } // corrupt vault = no account, never throw
    }

    private static void ProtectDirectory(string dir)
    {
        var security = new DirectorySecurity();
        security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
        foreach (var sid in new[] { WellKnownSidType.LocalSystemSid, WellKnownSidType.BuiltinAdministratorsSid })
            security.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(sid, null),
                FileSystemRights.FullControl,
                InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
                PropagationFlags.None, AccessControlType.Allow));
        new DirectoryInfo(dir).SetAccessControl(security);
    }

    private static void ProtectFile(string path)
    {
        var security = new FileSecurity();
        security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
        foreach (var sid in new[] { WellKnownSidType.LocalSystemSid, WellKnownSidType.BuiltinAdministratorsSid })
            security.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(sid, null),
                FileSystemRights.FullControl, AccessControlType.Allow));
        new FileInfo(path).SetAccessControl(security);
    }
}
