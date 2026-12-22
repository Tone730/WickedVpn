using Microsoft.Win32;

namespace Wicked.Core.Engine;

/// <summary>
/// v0.5.7 system-wide Windows user proxy (HKCU Internet Settings).
/// OFF by default; only local Wicked proxy ports are accepted. Original
/// ProxyEnable/ProxyServer/ProxyOverride are saved before first enable
/// and restored verbatim on disable. Apps that ignore the system proxy
/// are not covered — UI must say so. Service runs as the user session
/// context for HKCU; if registry access fails, report failure, never fake.
/// </summary>
public static class SystemProxy
{
    private static readonly int[] AllowedPorts = [1080, 10808, 10809, 10812, 10813];
    private static (object? Enable, object? Server, object? Override)? _saved;
    private const string KeyPath = @"Software\Microsoft\Windows\CurrentVersion\Internet Settings";

    public static string Enable(int port, string kind)
    {
        if (!AllowedPorts.Contains(port) || kind is not ("socks5" or "http")) return "invalid";
        if (!OperatingSystem.IsWindows()) return "unsupported";
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(KeyPath, writable: true);
            if (key is null) return "failed";
            _saved ??= (key.GetValue("ProxyEnable"), key.GetValue("ProxyServer"), key.GetValue("ProxyOverride"));
            key.SetValue("ProxyServer", kind == "socks5" ? $"socks=127.0.0.1:{port}" : $"127.0.0.1:{port}");
            key.SetValue("ProxyOverride", "<local>");
            key.SetValue("ProxyEnable", 1, RegistryValueKind.DWord);
            return "on";
        }
        catch { return "failed"; }
    }

    public static string Disable()
    {
        if (!OperatingSystem.IsWindows()) return "unsupported";
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(KeyPath, writable: true);
            if (key is null) return "failed";
            if (_saved is { } s)
            {
                Restore(key, "ProxyEnable", s.Enable);
                Restore(key, "ProxyServer", s.Server);
                Restore(key, "ProxyOverride", s.Override);
                _saved = null;
            }
            else key.SetValue("ProxyEnable", 0, RegistryValueKind.DWord);
            return "off";
        }
        catch { return "failed"; }
    }

    private static void Restore(RegistryKey key, string name, object? value)
    {
        if (value is null) key.DeleteValue(name, throwOnMissingValue: false);
        else key.SetValue(name, value);
    }

    public static string Status()
    {
        if (!OperatingSystem.IsWindows()) return "unsupported";
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(KeyPath);
            var on = key?.GetValue("ProxyEnable") is 1;
            var server = key?.GetValue("ProxyServer") as string ?? "";
            // Only ever report our own local endpoint, never echo a
            // pre-existing user proxy value back to the UI.
            var ours = AllowedPorts.Any(p => server.Contains($"127.0.0.1:{p}"));
            return on && ours ? $"on:{server}" : "off";
        }
        catch { return "failed"; }
    }
}
