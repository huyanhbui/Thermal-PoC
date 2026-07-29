// Loads config.json sitting next to the exe: which node this is + where the server is.
using System.Text.Json;

public record AgentConfig(string NodeName, string ServerUrl)
{
    public static AgentConfig Load()
    {
        var path = Path.Combine(AppContext.BaseDirectory, "config.json");
        if (!File.Exists(path))
            throw new FileNotFoundException(
                $"config.json not found at {path}. Copy it next to the exe and " +
                "set nodeName + serverUrl (http://<computer1-ip>:8000).");
        var cfg = JsonSerializer.Deserialize<AgentConfig>(File.ReadAllText(path),
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
        if (cfg is null || string.IsNullOrWhiteSpace(cfg.NodeName)
                        || string.IsNullOrWhiteSpace(cfg.ServerUrl))
            throw new InvalidDataException("config.json must set nodeName and serverUrl.");
        return cfg;
    }
}
