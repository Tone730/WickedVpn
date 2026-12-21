using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;

namespace Wicked.Core.Engine;

/// <summary>
/// Reads the VpnHood access key from a service-owned DPAPI machine-protected
/// file. LocalMachine DPAPI is paired with an explicit SYSTEM/Administrators
/// DACL; DPAPI machine scope alone is not an access-control boundary.
/// </summary>
public sealed class DpapiAccessKeyProvider : IAccessKeyProvider
{
    public const string SupportedReference = "vault:VpnHoodAccessKey";
    private const int MaximumSecretBytes = 16 * 1024;
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("WickedVPN|VpnHoodAccessKey|v1");
    private readonly string _secretPath;

    public DpapiAccessKeyProvider()
    {
        var root = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
        _secretPath = Path.Combine(root, "WickedVPN", "Secrets", "vpnhood-access-key.dpapi");
    }

    public Task<string> GetAccessKeyAsync(string reference, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (!string.Equals(reference, SupportedReference, StringComparison.Ordinal))
            throw new ArgumentException("Unsupported credential reference.", nameof(reference));

        if (!OperatingSystem.IsWindows())
            throw new PlatformNotSupportedException("The Wicked VPN credential vault requires Windows DPAPI.");

        if (!File.Exists(_secretPath))
            throw new InvalidOperationException("The Wicked VPN credential store has not been provisioned.");

        var applicationDirectory = Path.GetDirectoryName(Path.GetDirectoryName(_secretPath)!)!;
        var directory = Path.GetDirectoryName(_secretPath)!;
        EnsureNotReparsePoint(applicationDirectory);
        EnsureNotReparsePoint(directory);
        EnsureNotReparsePoint(_secretPath);
        VerifyProtectedDirectory(applicationDirectory);
        VerifyProtectedDirectory(directory);
        VerifyProtectedFile(_secretPath);

        // Keep both buffers inside one cleanup scope: DPAPI can fail before a
        // plaintext buffer exists, and file reads can fail after allocation.
        byte[]? encrypted = null;
        byte[]? clear = null;
        try
        {
            using (var stream = new FileStream(_secretPath, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                if (stream.Length is < 1 or > MaximumSecretBytes + 4096)
                    throw new InvalidDataException("The credential vault file has an invalid size.");
                encrypted = new byte[checked((int)stream.Length)];
                stream.ReadExactly(encrypted);
            }

            if (encrypted.Length is < 1 or > MaximumSecretBytes + 4096)
                throw new InvalidDataException("The credential vault file has an invalid size.");

            clear = ProtectedData.Unprotect(encrypted, Entropy, DataProtectionScope.LocalMachine);
            if (clear.Length is < 1 or > MaximumSecretBytes)
                throw new InvalidDataException("The stored VPN credential has an invalid size.");
            var value = new UTF8Encoding(false, true).GetString(clear);
            if (string.IsNullOrWhiteSpace(value) || value.Any(char.IsControl))
                throw new InvalidDataException("The stored VPN credential has an invalid format.");
            return Task.FromResult(value);
        }
        finally
        {
            if (clear is not null) CryptographicOperations.ZeroMemory(clear);
            if (encrypted is not null) CryptographicOperations.ZeroMemory(encrypted);
        }
    }

    /// <summary>
    /// Called only by an elevated, trusted provisioning host. The secret must
    /// be supplied through a protected input channel, never command-line args
    /// or environment variables.
    /// </summary>
    public static void Provision(ReadOnlySpan<char> accessKey)
    {
        if (!OperatingSystem.IsWindows())
            throw new PlatformNotSupportedException("The Wicked VPN credential vault requires Windows DPAPI.");

        var encoder = new UTF8Encoding(false, true);
        var byteCount = encoder.GetByteCount(accessKey);
        if (byteCount is < 1 or > MaximumSecretBytes)
            throw new ArgumentException("The VPN access key must be valid UTF-8 text no larger than 16 KiB.", nameof(accessKey));
        foreach (var character in accessKey)
        {
            if (char.IsControl(character))
                throw new ArgumentException("The VPN access key contains an invalid control character.", nameof(accessKey));
        }

        var clear = new byte[byteCount];
        encoder.GetBytes(accessKey, clear.AsSpan());
        byte[]? encrypted = null;
        string? temporary = null;
        try
        {
            var root = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
            var applicationDirectory = Path.Combine(root, "WickedVPN");
            var directory = Path.Combine(applicationDirectory, "Secrets");
            EnsureNotReparsePoint(applicationDirectory);
            Directory.CreateDirectory(applicationDirectory);
            EnsureNotReparsePoint(applicationDirectory);
            EnsureProtectedDirectory(applicationDirectory);
            EnsureNotReparsePoint(directory);
            Directory.CreateDirectory(directory);
            EnsureNotReparsePoint(directory);
            EnsureProtectedDirectory(directory);

            var path = Path.Combine(directory, "vpnhood-access-key.dpapi");
            temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            EnsureNotReparsePoint(path);
            EnsureNotReparsePoint(temporary);
            encrypted = ProtectedData.Protect(clear, Entropy, DataProtectionScope.LocalMachine);
            using (var stream = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
            {
                stream.Write(encrypted);
                stream.Flush(true);
            }
            EnsureNotReparsePoint(temporary);
            EnsureProtectedFile(temporary);
            EnsureNotReparsePoint(path);
            File.Move(temporary, path, true);
            temporary = null;
            EnsureProtectedFile(path);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(clear);
            if (encrypted is not null) CryptographicOperations.ZeroMemory(encrypted);
            if (temporary is not null && File.Exists(temporary)) File.Delete(temporary);
        }
    }

    private static void EnsureNotReparsePoint(string path)
    {
        if (!File.Exists(path) && !Directory.Exists(path))
            return;

        var attributes = File.GetAttributes(path);
        if ((attributes & FileAttributes.ReparsePoint) != 0)
            throw new IOException("The credential vault refuses to access a reparse-point path.");
    }

    private static void VerifyProtectedDirectory(string path)
    {
        var security = new DirectoryInfo(path).GetAccessControl(AccessControlSections.Access);
        VerifyRestrictedDacl(security, isDirectory: true, path);
    }

    private static void VerifyProtectedFile(string path)
    {
        var security = new FileInfo(path).GetAccessControl(AccessControlSections.Access);
        VerifyRestrictedDacl(security, isDirectory: false, path);
    }

    private static void VerifyRestrictedDacl(FileSystemSecurity security, bool isDirectory, string path)
    {
        if (!security.AreAccessRulesProtected)
            throw new UnauthorizedAccessException("The credential vault DACL is inheritable.");

        var system = new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null);
        var administrators = new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null);
        var rules = security.GetAccessRules(includeExplicit: true, includeInherited: true, targetType: typeof(SecurityIdentifier))
            .Cast<FileSystemAccessRule>()
            .ToArray();

        if (rules.Length != 2)
            throw new UnauthorizedAccessException("The credential vault DACL contains unexpected access rules.");

        var hasSystem = false;
        var hasAdministrators = false;
        foreach (var rule in rules)
        {
            if (rule.AccessControlType != AccessControlType.Allow ||
                rule.FileSystemRights != FileSystemRights.FullControl ||
                rule.IsInherited ||
                rule.PropagationFlags != PropagationFlags.None)
                throw new UnauthorizedAccessException("The credential vault DACL contains an unexpected access rule.");

            if (isDirectory &&
                rule.InheritanceFlags != (InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit))
                throw new UnauthorizedAccessException("The credential directory DACL has unexpected inheritance flags.");
            if (!isDirectory && rule.InheritanceFlags != InheritanceFlags.None)
                throw new UnauthorizedAccessException("The credential file DACL has unexpected inheritance flags.");

            if (rule.IdentityReference.Equals(system)) hasSystem = true;
            else if (rule.IdentityReference.Equals(administrators)) hasAdministrators = true;
            else throw new UnauthorizedAccessException("The credential vault DACL grants access to an unexpected principal.");
        }

        if (!hasSystem || !hasAdministrators)
            throw new UnauthorizedAccessException("The credential vault DACL is missing a required principal.");
    }

    private static void EnsureProtectedDirectory(string path)
    {
        var security = new DirectorySecurity();
        security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
        security.AddAccessRule(new FileSystemAccessRule(
            new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null),
            FileSystemRights.FullControl, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
            PropagationFlags.None, AccessControlType.Allow));
        security.AddAccessRule(new FileSystemAccessRule(
            new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null),
            FileSystemRights.FullControl, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
            PropagationFlags.None, AccessControlType.Allow));
        new DirectoryInfo(path).SetAccessControl(security);
    }

    private static void EnsureProtectedFile(string path)
    {
        var security = new FileSecurity();
        security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
        security.AddAccessRule(new FileSystemAccessRule(
            new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null),
            FileSystemRights.FullControl, AccessControlType.Allow));
        security.AddAccessRule(new FileSystemAccessRule(
            new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null),
            FileSystemRights.FullControl, AccessControlType.Allow));
        new FileInfo(path).SetAccessControl(security);
    }
}
