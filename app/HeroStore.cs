using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace DeckOfHeroes;

/// <summary>One readable file per hero, named after them. Nothing is ever deleted: removed heroes move to a side folder.</summary>
sealed class HeroStore {
	readonly Dictionary<string, string> files = new();
	static string Removed => Path.Combine(Folder.Heroes, "removed");
	static readonly Regex Id = new("\"id\"\\s*:\\s*\"([^\"]+)\"");

	public List<string> List () {
		files.Clear();
		var all = new List<string>();
		foreach (var f in Directory.EnumerateFiles(Folder.Heroes, "*.json")) {
			string text;
			try { text = File.ReadAllText(f, Encoding.UTF8); } catch (IOException e) { Program.Log($"{f}: {e.Message}"); continue; }
			var id = Id.Match(text);
			if (!id.Success) { Program.Log($"{f}: not a hero"); continue; }
			// A copied file has the same id. It becomes a hero of its own, so that neither overwrites the other
			var own = id.Groups[1].Value;
			if (files.ContainsKey(own)) {
				own = Guid.NewGuid().ToString();
				text = Id.Replace(text, $"\"id\": \"{own}\"", 1);
				Write(f, text);
			}
			files[own] = f;
			all.Add(text);
		}
		return all;
	}

	public void Save (string id, string name, string json) {
		Directory.CreateDirectory(Folder.Heroes);
		var want = Safe(name);
		files.TryGetValue(id, out var had);
		var stem = had == null ? null : Regex.Replace(Path.GetFileNameWithoutExtension(had), @" \(\d+\)$", "");
		var target = had != null && string.Equals(stem, want, StringComparison.OrdinalIgnoreCase) ? had : Free(Folder.Heroes, want);
		Write(target, json);
		if (had != null && had != target) Retry(() => File.Delete(had));
		files[id] = target;
	}

	public void Discard (string id) {
		if (!files.TryGetValue(id, out var f)) return;
		Directory.CreateDirectory(Removed);
		var to = Free(Removed, Path.GetFileNameWithoutExtension(f));
		Retry(() => File.Move(f, to));
		files[id] = to;
	}

	public void Restore (string id) {
		if (!files.TryGetValue(id, out var f) || !File.Exists(f)) throw new IOException("That hero's file is no longer there.");
		var to = Free(Folder.Heroes, Path.GetFileNameWithoutExtension(f));
		Retry(() => File.Move(f, to));
		files[id] = to;
	}

	/// <summary>Written beside the old file first, then swapped in, so a power cut can't leave half a hero.</summary>
	static void Write (string file, string text) {
		var part = file + ".part";
		Retry(() => {
			using (var s = new FileStream(part, FileMode.Create, FileAccess.Write, FileShare.None)) {
				var b = new UTF8Encoding(false).GetBytes(text);
				s.Write(b, 0, b.Length);
				s.Flush(true);
			}
			if (File.Exists(file)) File.Replace(part, file, null); else File.Move(part, file);
		});
	}

	static string Free (string dir, string stem) {
		for (var n = 1; ; n++) {
			var f = Path.Combine(dir, n == 1 ? $"{stem}.json" : $"{stem} ({n}).json");
			if (!File.Exists(f)) return f;
		}
	}

	static string Safe (string name) {
		var s = new string((name ?? "").Select(c => Path.GetInvalidFileNameChars().Contains(c) ? ' ' : c).ToArray());
		s = Regex.Replace(s, @"\s+", " ").Trim().TrimEnd('.');
		if (s.Length > 60) s = s.Substring(0, 60).Trim();
		return s.Length == 0 || Regex.IsMatch(s, @"^(con|prn|aux|nul|com\d|lpt\d)$", RegexOptions.IgnoreCase) ? "Unnamed hero" : s;
	}

	/// <summary>OneDrive and virus scanners hold files for a moment. A few short waits get past that.</summary>
	static void Retry (Action act) {
		for (var i = 0; ; i++) {
			try { act(); return; } catch (Exception e) when (i < 6 && e is IOException or UnauthorizedAccessException) { Thread.Sleep(40 << i); }
		}
	}
}
