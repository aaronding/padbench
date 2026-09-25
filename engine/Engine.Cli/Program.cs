using System.Reflection;
using System.Text.Json;
using Engine.Core;

// The engine's front end. For now it only introduces itself with one JSON line on stdout. Then it
// waits for stdin to close, which is how the host tells it to stop, so it never outlives the app.

string version =
    typeof(HelloMessage).Assembly
        .GetCustomAttribute<AssemblyInformationalVersionAttribute>()
        ?.InformationalVersion
    ?? "unknown";

Console.Out.WriteLine(
    JsonSerializer.Serialize(HelloMessage.For(version), MessageJson.Default.HelloMessage));
Console.Out.Flush();

while (Console.In.ReadLine() is not null)
{
    // Commands arrive here in the thin slice. Until then, input is read and ignored.
}
