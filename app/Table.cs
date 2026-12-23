using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DeckOfHeroes;

/// <summary>The window. It shows the interface from inside the exe and does what a page can't: files, folders and the download.</summary>
sealed class Table : Form {
	// ".example" can never be a real site, so nothing here ever leaves the computer
	const string Home = "https://deck.example/";
	static readonly Color Wood = Color.FromArgb(13, 8, 5);

	readonly WebView2 view = new() {Dock = DockStyle.Fill, DefaultBackgroundColor = Wood};
	readonly Dictionary<string, byte[]> pages = new(StringComparer.OrdinalIgnoreCase);
	readonly JavaScriptSerializer json = new() {MaxJsonLength = int.MaxValue};
	readonly HeroStore heroes = new();
	readonly CancellationTokenSource closing = new();
	bool installing, settled;

	public Table () {
		Text = Program.Name;
		BackColor = Wood;
		Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
		AutoScaleMode = AutoScaleMode.None;
		MinimumSize = new Size(720, 480);
		Place();
		Controls.Add(view);
		Load += async (_, _) => await Begin();
		FormClosing += Depart;
	}

	// ---------------------------------------------------------------- window

	void Place () {
		var area = Screen.FromPoint(Cursor.Position).WorkingArea;
		StartPosition = FormStartPosition.Manual;
		var w = Math.Min(area.Width, Math.Max(1000, area.Width * 86 / 100));
		var h = Math.Min(area.Height, Math.Max(640, area.Height * 90 / 100));
		Bounds = new Rectangle(area.X + (area.Width - w) / 2, area.Y + (area.Height - h) / 2, w, h);
		try {
			var s = File.ReadAllText(WindowFile).Split(' ');
			var r = new Rectangle(int.Parse(s[0]), int.Parse(s[1]), int.Parse(s[2]), int.Parse(s[3]));
			foreach (var screen in Screen.AllScreens) if (screen.WorkingArea.IntersectsWith(Rectangle.Inflate(r, -80, -40))) Bounds = r;
			if (s[4] == "max") WindowState = FormWindowState.Maximized;
		} catch (Exception e) when (e is IOException or FormatException or IndexOutOfRangeException or UnauthorizedAccessException or OverflowException) { /* first start, or an unreadable note: the default is fine */ }
	}
	static string WindowFile => Path.Combine(Folder.Cache, "window.txt");
	static string SettingsFile => Path.Combine(Folder.Cache, "settings.json");

	[DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute (IntPtr w, int what, ref int value, int size);
	protected override void OnHandleCreated (EventArgs e) {
		base.OnHandleCreated(e);
		int dark = 1, caption = 0x060E18, text = 0x92D6F0; // dark frame, wood-brown title bar, brass title (Windows 11; ignored elsewhere)
		DwmSetWindowAttribute(Handle, 20, ref dark, 4);
		DwmSetWindowAttribute(Handle, 35, ref caption, 4);
		DwmSetWindowAttribute(Handle, 36, ref text, 4);
	}

	async void Depart (object? sender, FormClosingEventArgs e) {
		if (settled || view.CoreWebView2 == null) { Remember(); closing.Cancel(); return; }
		// Let the page hand over its last change first
		e.Cancel = true;
		settled = true;
		try { await Task.WhenAny(view.ExecuteScriptAsync("window.lastWords && window.lastWords()"), Task.Delay(800)); await Task.Delay(120); } catch (Exception x) { Program.Log(x.Message); }
		Close();
	}
	void Remember () {
		var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
		try { File.WriteAllText(WindowFile, $"{r.X} {r.Y} {r.Width} {r.Height} {(WindowState == FormWindowState.Maximized ? "max" : "normal")}"); } catch (IOException) { /* only a convenience */ }
	}

	// ---------------------------------------------------------------- opening

	async Task Begin () {
		try {
			ReadPages();
			CoreWebView2Environment.SetLoaderDllFolderPath(Loader());
			var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Folder.Cache, "browser"));
			await view.EnsureCoreWebView2Async(env);
		} catch (WebView2RuntimeNotFoundException) {
			if (MessageBox.Show("This PC is missing a part of Windows called \"WebView2\", which draws the table. It is free and comes from Microsoft.\n\nOpen Microsoft's download page now? Afterwards, simply start Deck of Heroes again.", Program.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
				Process.Start("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
			settled = true;
			Close();
			return;
		}
		var core = view.CoreWebView2;
		var s = core.Settings;
		s.AreDefaultContextMenusEnabled = false;
		s.AreDevToolsEnabled = false;
		s.AreBrowserAcceleratorKeysEnabled = false;
		s.IsStatusBarEnabled = false;
		s.IsZoomControlEnabled = false;
		s.IsPinchZoomEnabled = false;
		s.IsSwipeNavigationEnabled = false;
		s.IsGeneralAutofillEnabled = false;
		s.IsPasswordAutosaveEnabled = false;

		core.AddWebResourceRequestedFilter(Home + "*", CoreWebView2WebResourceContext.All);
		core.WebResourceRequested += (_, e) => {
			var name = Uri.UnescapeDataString(new Uri(e.Request.Uri).AbsolutePath.TrimStart('/'));
			if (name == "") name = "index.html";
			e.Response = (pages.TryGetValue(name, out var body) ? body : Rule(name)) is {} found
				? core.Environment.CreateWebResourceResponse(new MemoryStream(found), 200, "OK", $"Content-Type: {Mime(name)}\r\nCache-Control: no-cache")
				: core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "");
		};
		// The table is the only page there is
		core.NavigationStarting += (_, e) => { if (!e.Uri.StartsWith(Home, StringComparison.Ordinal)) e.Cancel = true; };
		core.NewWindowRequested += (_, e) => e.Handled = true;
		core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
		core.ProcessFailed += (_, e) => { Program.Log($"browser: {e.ProcessFailedKind}"); if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) core.Reload(); };
		core.WebMessageReceived += async (_, e) => { if (e.Source.StartsWith(Home, StringComparison.Ordinal)) await Answer(e.WebMessageAsJson); };
		core.Navigate(Home);
	}

	/// <summary>A file of the downloaded rules, read fresh from the data folder. Only files inside that folder are ever handed out.</summary>
	static byte[]? Rule (string name) {
		if (!name.StartsWith("rules/", StringComparison.Ordinal)) return null;
		try {
			var root = Path.GetFullPath(Installer.Data) + Path.DirectorySeparatorChar;
			var file = Path.GetFullPath(Path.Combine(root, name.Substring("rules/".Length)));
			return file.StartsWith(root, StringComparison.OrdinalIgnoreCase) && File.Exists(file) ? File.ReadAllBytes(file) : null;
		} catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { Program.Log($"{name}: {e.Message}"); return null; }
	}

	void ReadPages () {
		using var zip = new ZipArchive(Program.Resource("ui.zip")!, ZipArchiveMode.Read);
		foreach (var e in zip.Entries) {
			if (e.Name == "") continue;
			using var from = e.Open();
			using var to = new MemoryStream();
			from.CopyTo(to);
			pages[e.FullName.Replace('\\', '/')] = to.ToArray();
		}
	}

	/// <summary>The one native file the browser component needs. It has to lie on disk, so it goes to the cache.</summary>
	static string Loader () {
		var kind = RuntimeInformation.ProcessArchitecture switch { Architecture.Arm64 => "arm64", Architecture.X86 => "x86", _ => "x64" };
		var dir = Path.Combine(Folder.Cache, "loader", $"{typeof(CoreWebView2Environment).Assembly.GetName().Version}-{kind}");
		var file = Path.Combine(dir, "WebView2Loader.dll");
		using var from = Program.Resource($"loader.{kind}")!;
		if (!File.Exists(file) || new FileInfo(file).Length != from.Length) {
			Directory.CreateDirectory(dir);
			using var to = File.Create(file);
			from.CopyTo(to);
		}
		return dir;
	}

	static string Mime (string name) => Path.GetExtension(name).ToLowerInvariant() switch {
		".html" => "text/html; charset=utf-8", ".js" => "text/javascript; charset=utf-8", ".css" => "text/css; charset=utf-8", ".webp" => "image/webp", ".svg" => "image/svg+xml", ".woff2" => "font/woff2", ".woff" => "font/woff", ".json" => "application/json", _ => "application/octet-stream",
	};

	// ---------------------------------------------------------------- what the page asks for

	async Task Answer (string message) {
		var m = json.Deserialize<Dictionary<string, object?>>(message);
		string Arg (string k) => m.TryGetValue(k, out var v) ? v as string ?? "" : "";
		object? value = null;
		string? error = null;
		try {
			switch (Arg("op")) {
				case "start": value = Start(); break;
				case "install": await Install(); break;
				case "chooseFolder": value = ChooseFolder(); break;
				case "list": value = heroes.List(); break;
				case "save": heroes.Save(Arg("hero"), Arg("name"), Arg("json")); break;
				case "discard": heroes.Discard(Arg("hero")); break;
				case "restore": heroes.Restore(Arg("hero")); break;
				case "settings": File.WriteAllText(SettingsFile, json.Serialize(m["value"])); break;
				case "openFolder": Process.Start("explorer.exe", $"\"{Folder.Heroes}\""); break;
				default: throw new InvalidOperationException($"Unknown request \"{Arg("op")}\"");
			}
		} catch (Exception e) {
			Program.Log($"{Arg("op")}: {e}");
			error = e.Message;
		}
		Send(new {id = m["id"], ok = error == null, value, error});
	}
	void Send (object what) { if (!IsDisposed && view.CoreWebView2 is {} core) core.PostWebMessageAsJson(json.Serialize(what)); }

	object Start () {
		var why = Folder.Open();
		var ready = why == null && Installer.Ready;
		object? settings = null;
		try { settings = json.DeserializeObject(File.ReadAllText(SettingsFile)); } catch (Exception e) when (e is IOException or ArgumentException) { /* nothing saved yet */ }
		return new {rules = Home + "rules/", state = why != null ? "blocked" : ready ? "ready" : "missing", folder = why != null ? Folder.Here : Folder.Data, reason = why, settings};
	}

	async Task Install () {
		if (installing) return;
		installing = true;
		try {
			await Installer.Run((phase, done, total) => {
				if (IsHandleCreated && !IsDisposed) BeginInvoke(new Action(() => Send(new {@event = "progress", phase, done, total})));
			}, closing.Token);
		} finally { installing = false; }
	}

	object ChooseFolder () {
		using var ask = new FolderBrowserDialog {Description = "Where should the rulebooks and your heroes be kept?", SelectedPath = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)};
		if (ask.ShowDialog(this) == DialogResult.OK && Folder.Choose(ask.SelectedPath) is {} why) MessageBox.Show(this, $"That folder can't be written to either.\n\n{why}", Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Information);
		return Start();
	}
}
