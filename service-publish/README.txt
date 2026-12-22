PLACEHOLDER - no Wicked Core service binary is bundled yet.
Publish the service here before building a real installer:
  dotnet publish service/Wicked.Core/Wicked.Core.csproj -c Release -r win-x64 --self-contained false -o service-publish
electron-builder copies this folder to resources/service in the packaged app.
Until Wicked.Core.exe is present here, an installed build will honestly report SERVICE UNAVAILABLE.
