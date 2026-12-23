using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace DeckOfHeroes;

static class Program {
	public const string Name = "Deck of Heroes";

	[STAThread]
	static void Main () {
		// The browser component travels inside the exe, so Windows has to be told where to find it
		AppDomain.CurrentDomain.AssemblyResolve += (_, e) => {
			using var s = Resource(new AssemblyName(e.Name).Name + ".dll");
			if (s == null) return null;
			var b = new byte[s.Length];
			for (int at = 0, n; at < b.Length && (n = s.Read(b, at, b.Length - at)) > 0;) at += n;
			return Assembly.Load(b);
		};
		Application.EnableVisualStyles();
		Application.SetCompatibleTextRenderingDefault(false);
		Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
		Application.ThreadException += (_, e) => Trouble(e.Exception);
		AppDomain.CurrentDomain.UnhandledException += (_, e) => Trouble(e.ExceptionObject as Exception);

		// Two windows writing the same heroes would overwrite each other, so a second start brings the first one forward
		using var only = new Mutex(true, @"Local\DeckOfHeroes." + Folder.Here.ToLowerInvariant().GetHashCode().ToString("x"), out var first);
		if (!first) { BringForward(); return; }
		Run();
	}

	[MethodImpl(MethodImplOptions.NoInlining)]
	static void Run () => Application.Run(new Table());

	public static Stream? Resource (string name) => Assembly.GetExecutingAssembly().GetManifestResourceStream(name);

	public static void Log (string text) {
		try { File.AppendAllText(Path.Combine(Folder.Cache, "trouble.txt"), $"{DateTime.Now:s} {text}\r\n"); } catch { /* a missing log must never stop the program */ }
	}

	static void Trouble (Exception? e) {
		Log(e?.ToString() ?? "unknown");
		MessageBox.Show($"Something went wrong. Your heroes are saved after every change, so you can close the program and open it again.\n\n{e?.Message}", Name, MessageBoxButtons.OK, MessageBoxIcon.Warning);
	}

	[DllImport("user32.dll")] static extern bool SetForegroundWindow (IntPtr w);
	[DllImport("user32.dll")] static extern bool ShowWindow (IntPtr w, int how);
	[DllImport("user32.dll")] static extern bool IsIconic (IntPtr w);

	static void BringForward () {
		var me = Process.GetCurrentProcess();
		foreach (var p in Process.GetProcessesByName(me.ProcessName)) {
			if (p.Id == me.Id || p.MainWindowHandle == IntPtr.Zero) continue;
			if (IsIconic(p.MainWindowHandle)) ShowWindow(p.MainWindowHandle, 9);
			SetForegroundWindow(p.MainWindowHandle);
			return;
		}
	}
}
