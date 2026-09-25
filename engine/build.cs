// Compiles the engine ahead of time and puts it where Tauri looks for its helper program:
// desktop/binaries/padengine-<target triple>[.exe]. .NET runs this file directly. Tauri runs it
// before `cargo tauri dev` and `cargo tauri build`, through `just engine-build`, and
// `just engine-build --target <triple>` builds for another architecture, such as
// aarch64-pc-windows-msvc on an x64 PC.

using System.ComponentModel;
using System.Diagnostics;
using System.Diagnostics.CodeAnalysis;
using System.Text.Json;

string engine = AppContext.GetData("EntryPointFileDirectoryPath") as string
    ?? Fail<string>("run this file with `dotnet run build.cs`, which tells it where it is.");
string root = Path.GetFullPath(Path.Combine(engine, ".."));

string triple = TargetTriple(args);
string runtime = RuntimeFor(triple);
string exe = triple.Contains("windows", StringComparison.Ordinal) ? ".exe" : "";
string version = AppVersion(Path.Combine(root, "desktop", "tauri.conf.json"));
string published = Path.Combine(engine, "Engine.Cli", "bin", "publish", runtime);

var publish = new ProcessStartInfo("dotnet")
{
    // Inside engine/, so dotnet picks up engine/global.json: it looks from the current folder.
    WorkingDirectory = engine,
};
publish.ArgumentList.Add("publish");
publish.ArgumentList.Add(Path.Combine("Engine.Cli", "Engine.Cli.csproj"));
publish.ArgumentList.Add("--configuration");
publish.ArgumentList.Add("Release");
publish.ArgumentList.Add("--runtime");
publish.ArgumentList.Add(runtime);
publish.ArgumentList.Add("--output");
publish.ArgumentList.Add(published);
publish.ArgumentList.Add($"-p:Version={version}");
publish.ArgumentList.Add("--nologo");

// On Windows, NativeAOT links through Visual Studio's VsDevCmd.bat, which changes into the Visual
// Studio Installer folder and runs vswhere.exe there by bare name. Where running programs from the
// current directory is switched off (NoDefaultCurrentDirectoryInExePath, common on hardened
// machines and CI), that fails and the link breaks. Putting the folder on PATH for this build fixes
// it without touching the setting. Git Bash also drops ProgramFiles(x86), whose name has
// parentheses, so it is restored.
if (OperatingSystem.IsWindows())
{
    string programFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
    string installer = Path.Combine(programFilesX86, "Microsoft Visual Studio", "Installer");
    publish.Environment["ProgramFiles(x86)"] = programFilesX86;
    publish.Environment["PATH"] = $"{installer};{publish.Environment["PATH"]}";
}

Console.WriteLine($"engine-build: padengine {version} for {triple} ({runtime})");
int status = Run(publish);
if (status != 0)
{
    Fail<int>($"dotnet publish failed with exit code {status}.");
}

string binaries = Path.Combine(root, "desktop", "binaries");
Directory.CreateDirectory(binaries);
string sidecar = Path.Combine(binaries, $"padengine-{triple}{exe}");
File.Copy(Path.Combine(published, $"padengine{exe}"), sidecar, overwrite: true);
Console.WriteLine($"engine-build: wrote {sidecar}");

// Which target to build for: asked for, then what Tauri is building, then this machine.
static string TargetTriple(string[] args)
{
    int asked = Array.IndexOf(args, "--target");
    if (asked != -1)
    {
        return asked + 1 < args.Length
            ? args[asked + 1]
            : Fail<string>("--target needs a target triple after it.");
    }

    string? fromTauri = Environment.GetEnvironmentVariable("TAURI_ENV_TARGET_TRIPLE");
    if (!string.IsNullOrEmpty(fromTauri))
    {
        return fromTauri;
    }

    const string HostLine = "host: ";
    string? host = Output("rustc", "-vV")?
        .Split('\n')
        .Select(line => line.Trim())
        .FirstOrDefault(line => line.StartsWith(HostLine, StringComparison.Ordinal));
    return host?[HostLine.Length..]
        ?? Fail<string>("cannot tell which target to build for: rustc is not installed.");
}

// The .NET runtime identifier for each Rust target triple Tauri builds for.
static string RuntimeFor(string triple) => triple switch
{
    "x86_64-pc-windows-msvc" => "win-x64",
    "aarch64-pc-windows-msvc" => "win-arm64",
    "x86_64-apple-darwin" => "osx-x64",
    "aarch64-apple-darwin" => "osx-arm64",
    "x86_64-unknown-linux-gnu" => "linux-x64",
    "aarch64-unknown-linux-gnu" => "linux-arm64",
    _ => Fail<string>($"no .NET runtime identifier known for {triple}."),
};

// The engine ships only inside the desktop app, so it carries the app's version.
static string AppVersion(string tauriConfig)
{
    using JsonDocument config = JsonDocument.Parse(File.ReadAllText(tauriConfig));
    string? version = config.RootElement.TryGetProperty("version", out JsonElement value)
        && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;
    string[] parts = version?.Split('.') ?? [];
    bool plain = parts.Length == 3
        && parts.All(part => part.Length > 0 && part.All(char.IsAsciiDigit));
    return plain
        ? version!
        : Fail<string>($"{tauriConfig} needs \"version\" to be the app's version, like \"1.2.3\".");
}

// Runs a program with this one's console, and returns its exit code.
static int Run(ProcessStartInfo start)
{
    try
    {
        using Process process = Process.Start(start)!;
        process.WaitForExit();
        return process.ExitCode;
    }
    catch (Win32Exception error)
    {
        return Fail<int>($"could not run {start.FileName}: {error.Message}");
    }
}

// Runs a program and returns what it printed, or null if it is missing or fails.
static string? Output(string file, params string[] arguments)
{
    var start = new ProcessStartInfo(file) { RedirectStandardOutput = true };
    foreach (string argument in arguments)
    {
        start.ArgumentList.Add(argument);
    }

    try
    {
        using Process process = Process.Start(start)!;
        string output = process.StandardOutput.ReadToEnd();
        process.WaitForExit();
        return process.ExitCode == 0 ? output : null;
    }
    catch (Win32Exception)
    {
        return null;
    }
}

[DoesNotReturn]
static T Fail<T>(string message)
{
    Console.Error.WriteLine($"engine-build: {message}");
    Environment.Exit(1);
    throw new UnreachableException();
}
