using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;

namespace DeckOfHeroes;

/// <summary>Fetches the rules data once: download (carrying on where it stopped), check, unpack, done.</summary>
static class Installer {
	const string Version = "2.42.0";
	const string Zip = "5etools-v2.42.0.zip";
	const long Size = 50065394;
	const string Sha = "2c13f1d5c68309d4c28050e762a220f352a07d916b40980c60a3384a4fbb0b10";
	static readonly string Url = Environment.GetEnvironmentVariable("DOH_SOURCE") ?? $"https://github.com/5etools-mirror-3/5etools-src/releases/download/v{Version}/{Zip}";

	static string Mark => Path.Combine(Folder.Rules, "version.txt");
	static string Part => Path.Combine(Folder.Rules, Zip + ".part");
	public static string Data => Path.Combine(Folder.Rules, "data");
	public static bool Ready => File.Exists(Mark) && File.ReadAllText(Mark).Trim() == $"{Version} {Sha}" && Directory.Exists(Data);

	public static Task Run (Action<string, long, long> tell, CancellationToken stop) => Task.Run(() => {
		// The same zip lying beside the exe is used first, so the program can also be handed over without the internet
		var beside = Path.Combine(Folder.Here, Zip);
		var zip = File.Exists(beside) && Good(beside, tell, stop) ? beside : Download(tell, stop);
		Unpack(zip, tell, stop);
		if (zip == Part) File.Delete(Part);
	}, stop);

	static string Download (Action<string, long, long> tell, CancellationToken stop) {
		ServicePointManager.SecurityProtocol = SecurityProtocolType.SystemDefault;
		var spoiled = false;
		for (var idle = 0; ;) {
			var before = Arrived;
			try {
				Fetch(tell, stop);
				if (Good(Part, tell, stop)) return Part;
			} catch (Exception e) when (e is WebException or IOException && !stop.IsCancellationRequested) {
				// As long as something arrives between two cuts it keeps going. With no connection at all it says so soon
				idle = Arrived > before ? 0 : idle + 1;
				if (idle >= (NoConnection(e) ? 2 : 5) || Full(e)) throw new IOException(Plain(e), e);
				if (stop.WaitHandle.WaitOne(1000 << Math.Min(idle, 3))) throw new OperationCanceledException();
				continue;
			}
			// Complete but wrong: start clean, once
			File.Delete(Part);
			if (spoiled) throw new InvalidDataException("The download arrived damaged twice. Please try again later.");
			spoiled = true;
		}
	}

	static long Arrived => File.Exists(Part) ? new FileInfo(Part).Length : 0;

	static void Fetch (Action<string, long, long> tell, CancellationToken stop) {
		var have = Arrived;
		if (have == Size) return;
		if (have > Size) { File.Delete(Part); have = 0; }
		var ask = (HttpWebRequest)WebRequest.Create(Url);
		ask.UserAgent = "rules-download/1.0";
		ask.Timeout = 30000;
		ask.ReadWriteTimeout = 30000;
		ask.Proxy = WebRequest.GetSystemWebProxy();
		ask.Proxy.Credentials = CredentialCache.DefaultCredentials;
		if (have > 0) ask.AddRange(have);
		using var giveUp = stop.Register(ask.Abort);
		using var answer = (HttpWebResponse)ask.GetResponse();
		if (answer.StatusCode != HttpStatusCode.PartialContent) have = 0;
		using var from = answer.GetResponseStream()!;
		using var to = new FileStream(Part, have > 0 ? FileMode.Append : FileMode.Create, FileAccess.Write, FileShare.Read);
		var buffer = new byte[1 << 16];
		var last = Environment.TickCount;
		tell("download", have, Size);
		for (int n; (n = from.Read(buffer, 0, buffer.Length)) > 0;) {
			stop.ThrowIfCancellationRequested();
			to.Write(buffer, 0, n);
			have += n;
			if (have > Size) break;
			if (Environment.TickCount - last > 80) { last = Environment.TickCount; tell("download", have, Size); }
		}
		tell("download", have, Size);
		if (have < Size) throw new IOException("The connection was cut off.");
	}

	static bool Good (string file, Action<string, long, long> tell, CancellationToken stop) {
		using var s = File.OpenRead(file);
		if (s.Length != Size) return false;
		using var sha = SHA256.Create();
		var buffer = new byte[1 << 20];
		long done = 0;
		for (int n; (n = s.Read(buffer, 0, buffer.Length)) > 0;) {
			stop.ThrowIfCancellationRequested();
			sha.TransformBlock(buffer, 0, n, null, 0);
			tell("check", done += n, Size);
		}
		sha.TransformFinalBlock(buffer, 0, 0);
		return BitConverter.ToString(sha.Hash).Replace("-", "").Equals(Sha, StringComparison.OrdinalIgnoreCase);
	}

	/// <summary>Keeps the whole rules data. Only adventure stories stay behind, along with sounds and the website's own files.</summary>
	static void Unpack (string file, Action<string, long, long> tell, CancellationToken stop) {
		var fresh = Path.Combine(Folder.Rules, "data.part");
		if (Directory.Exists(fresh)) Directory.Delete(fresh, true);
		var root = Path.GetFullPath(fresh) + Path.DirectorySeparatorChar;
		using (var zip = ZipFile.OpenRead(file)) {
			var wanted = zip.Entries.Where(e => e.Name != "" && e.FullName.StartsWith("data/", StringComparison.Ordinal) && !e.FullName.StartsWith("data/adventure/", StringComparison.Ordinal)).ToList();
			long total = wanted.Sum(e => e.Length), done = 0;
			foreach (var e in wanted) {
				stop.ThrowIfCancellationRequested();
				var to = Path.GetFullPath(Path.Combine(fresh, e.FullName.Substring("data/".Length)));
				if (!to.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("The download holds a file with an unsafe name.");
				Directory.CreateDirectory(Path.GetDirectoryName(to)!);
				e.ExtractToFile(to, true);
				tell("unpack", done += e.Length, total);
			}
		}
		File.Delete(Mark);
		if (Directory.Exists(Data)) Directory.Delete(Data, true);
		for (var i = 0; ; i++) {
			// Virus scanners like to look at new folders for a moment
			try { Directory.Move(fresh, Data); break; } catch (IOException) when (i < 8) { Thread.Sleep(100 << Math.Min(i, 4)); }
		}
		File.WriteAllText(Mark, $"{Version} {Sha}");
	}

	static bool Full (Exception e) => e is IOException && (e.HResult & 0xFFFF) is 112 or 39;
	static bool NoConnection (Exception e) => e is WebException {Status: WebExceptionStatus.NameResolutionFailure or WebExceptionStatus.ConnectFailure or WebExceptionStatus.ProxyNameResolutionFailure};
	static string Plain (Exception e) => Full(e) ? "The disk is full. The rulebooks need about 150 MB while they are being unpacked."
		: NoConnection(e) ? "There seems to be no internet connection."
		: e is WebException {Response: HttpWebResponse r} ? $"The download page answered with \"{(int)r.StatusCode} {r.StatusDescription}\"."
		: e.Message;
}
