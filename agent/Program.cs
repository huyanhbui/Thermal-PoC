// Node Agent entry point. Two loops run concurrently:
//   telemetry loop: every 2s read sensors -> POST /ingest
//   job loop:       every 1s GET /jobs/next -> run burn job if given one
// All errors are logged and retried - the agent never crashes on a bad cycle.
using System.Text;
using System.Text.Json;

var testMode = args.Contains("--test-sensors");
using var sensors = new SensorReader();

if (testMode)
{
    var s = sensors.Read();
    Console.WriteLine($"CPU temp: {s.CpuTemp?.ToString("F1") ?? "n/a"} °C");
    Console.WriteLine($"GPU temp: {s.GpuTemp?.ToString("F1") ?? "n/a"} °C");
    Console.WriteLine($"CPU util: {s.CpuUtil?.ToString("F0") ?? "n/a"} %");
    Console.WriteLine($"Power:    {s.PowerW?.ToString("F1") ?? "n/a"} W");
    Console.WriteLine("If temps show n/a: make sure you ran as Administrator.");
    return;
}

var cfg = AgentConfig.Load();
var http = new HttpClient { BaseAddress = new Uri(cfg.ServerUrl),
                            Timeout = TimeSpan.FromSeconds(5) };
var logPath = Path.Combine(AppContext.BaseDirectory, "agent.log");
void Log(string msg)
{
    var line = $"{DateTime.Now:HH:mm:ss} {msg}";
    Console.WriteLine(line);
    try { File.AppendAllText(logPath, line + Environment.NewLine); } catch { }
}
Log($"[AGENT] {cfg.NodeName} starting, server = {cfg.ServerUrl}");

var telemetryLoop = Task.Run(async () =>
{
    while (true)
    {
        try
        {
            var s = sensors.Read();
            var body = JsonSerializer.Serialize(new Dictionary<string, object?>
            {
                ["node"] = cfg.NodeName,
                ["cpu_temp"] = s.CpuTemp, ["gpu_temp"] = s.GpuTemp,
                ["cpu_util"] = s.CpuUtil, ["power_w"] = s.PowerW,
            });
            var resp = await http.PostAsync("/ingest",
                new StringContent(body, Encoding.UTF8, "application/json"));
            if (!resp.IsSuccessStatusCode)
                Log($"[TELEMETRY] server said {(int)resp.StatusCode}");
        }
        catch (Exception ex)
        {
            Log($"[TELEMETRY] send failed: {ex.Message} (is the server up? firewall?)");
        }
        await Task.Delay(2000);
    }
});

var jobLoop = Task.Run(async () =>
{
    while (true)
    {
        try
        {
            var resp = await http.GetAsync($"/jobs/next?node={Uri.EscapeDataString(cfg.NodeName)}");
            if (resp.StatusCode == System.Net.HttpStatusCode.OK)
            {
                var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
                int duration = doc.RootElement.GetProperty("duration_s").GetInt32();
                int cores = doc.RootElement.GetProperty("cores").GetInt32();
                var id = doc.RootElement.GetProperty("id").GetString();
                Log($"[JOB] running {id}: {duration}s on {(cores == 0 ? "all" : cores.ToString())} cores");
                JobRunner.Run(duration, cores);
                Log($"[JOB] {id} done");
                continue;   // ask for the next job immediately
            }
        }
        catch (Exception ex)
        {
            Log($"[JOB] poll failed: {ex.Message}");
        }
        await Task.Delay(1000);
    }
});

await Task.WhenAll(telemetryLoop, jobLoop);
