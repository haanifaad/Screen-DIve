using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Forms;

#if HAS_WINRT_OCR
using Windows.Globalization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;
#endif
#if HAS_SPEECH
using System.Speech.Recognition;
using System.Speech.Synthesis;
#endif

namespace ScreenDiveNative
{
    static class Win32
    {
        public const int SM_XVIRTUALSCREEN = 76;
        public const int SM_YVIRTUALSCREEN = 77;
        public const int SM_CXVIRTUALSCREEN = 78;
        public const int SM_CYVIRTUALSCREEN = 79;
        public const int SM_CMONITORS = 80;

        public const int SRCCOPY = 0x00CC0020;
        public const int CAPTUREBLT = 0x40000000;
        public const int CURSOR_SHOWING = 0x00000001;
        public const int DI_NORMAL = 0x0003;

        public const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
        public const int DWMWA_CLOAKED = 14;

        public const int GWL_EXSTYLE = -20;
        public const int WS_EX_TOOLWINDOW = 0x00000080;
        public const int WS_EX_APPWINDOW = 0x00040000;

        public const int SW_HIDE = 0;
        public const int SW_SHOWNORMAL = 1;
        public const int SW_SHOWMINIMIZED = 2;
        public const int SW_SHOWMAXIMIZED = 3;
        public const int SW_RESTORE = 9;

        public const uint WM_CLOSE = 0x0010;
        public const uint WM_KEYDOWN = 0x0100;
        public const uint WM_KEYUP = 0x0101;
        public const uint WM_CHAR = 0x0102;
        public const uint WM_LBUTTONDOWN = 0x0201;
        public const uint WM_LBUTTONUP = 0x0202;
        public const uint WM_RBUTTONDOWN = 0x0204;
        public const uint WM_RBUTTONUP = 0x0205;
        public const uint WM_MOUSEWHEEL = 0x020A;

        public const uint INPUT_MOUSE = 0;
        public const uint INPUT_KEYBOARD = 1;

        public const uint MOUSEEVENTF_MOVE = 0x0001;
        public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        public const uint MOUSEEVENTF_LEFTUP = 0x0004;
        public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
        public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
        public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
        public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
        public const uint MOUSEEVENTF_WHEEL = 0x0800;
        public const uint MOUSEEVENTF_HWHEEL = 0x01000;
        public const uint MOUSEEVENTF_ABSOLUTE = 0x8000;
        public const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;

        public const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
        public const uint KEYEVENTF_KEYUP = 0x0002;
        public const uint KEYEVENTF_UNICODE = 0x0004;

        public const uint SWP_NOZORDER = 0x0004;
        public const uint SWP_NOACTIVATE = 0x0010;

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT { public int X, Y; }

        [StructLayout(LayoutKind.Sequential)]
        public struct CURSORINFO
        {
            public int cbSize;
            public int flags;
            public IntPtr hCursor;
            public POINT ptScreenPos;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct ICONINFO
        {
            public bool fIcon;
            public int xHotspot;
            public int yHotspot;
            public IntPtr hbmMask;
            public IntPtr hbmColor;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MONITORINFOEX
        {
            public int cbSize;
            public RECT rcMonitor;
            public RECT rcWork;
            public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
            public string szDevice;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct INPUT
        {
            public uint type;
            public InputUnion U;
        }

        [StructLayout(LayoutKind.Explicit)]
        public struct InputUnion
        {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MOUSEINPUT
        {
            public int dx;
            public int dy;
            public int mouseData;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct KEYBDINPUT
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct HARDWAREINPUT
        {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }

        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
        public delegate bool MonitorEnumProc(IntPtr hMonitor, IntPtr hdcMonitor, ref RECT lprcMonitor, IntPtr dwData);

        [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
        [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
        [DllImport("user32.dll")] public static extern uint GetDpiForSystem();
        [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hwnd);
        [DllImport("user32.dll")] public static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr lprcClip, MonitorEnumProc lpfnEnum, IntPtr dwData);
        [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFOEX lpmi);
        [DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr hmonitor, int dpiType, out uint dpiX, out uint dpiY);

        [DllImport("user32.dll")] public static extern IntPtr GetDesktopWindow();
        [DllImport("user32.dll")] public static extern IntPtr GetWindowDC(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);
        [DllImport("gdi32.dll")] public static extern IntPtr CreateCompatibleDC(IntPtr hDC);
        [DllImport("gdi32.dll")] public static extern IntPtr CreateCompatibleBitmap(IntPtr hDC, int nWidth, int nHeight);
        [DllImport("gdi32.dll")] public static extern IntPtr SelectObject(IntPtr hDC, IntPtr hObject);
        [DllImport("gdi32.dll")] public static extern bool BitBlt(IntPtr hdcDest, int xDest, int yDest, int wDest, int hDest, IntPtr hdcSrc, int xSrc, int ySrc, int rop);
        [DllImport("gdi32.dll")] public static extern bool DeleteDC(IntPtr hDC);
        [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr hObject);

        [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
        [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
        [DllImport("user32.dll")] public static extern bool GetCursorInfo(ref CURSORINFO pci);
        [DllImport("user32.dll")] public static extern bool GetIconInfo(IntPtr hIcon, out ICONINFO piconinfo);
        [DllImport("user32.dll")] public static extern bool DrawIconEx(IntPtr hdc, int xLeft, int yTop, IntPtr hIcon, int cxWidth, int cyWidth, int istepIfAniCur, IntPtr hbrFlickerFreeDraw, int diFlags);
        [DllImport("user32.dll")] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
        [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
        [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
        [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
        [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
        [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
        [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);
        [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

        [DllImport("user32.dll")] public static extern bool OpenInputDesktop(uint dwFlags, bool fInherit, uint dwDesiredAccess);
        [DllImport("user32.dll")] public static extern short VkKeyScan(char ch);
        [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint uCode, uint uMapType);
        [DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr hWnd, ref POINT lpPoint);
        [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT pt);
        [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hwnd, int gaFlags);
        [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
        [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
        [DllImport("user32.dll")] public static extern bool GetGUIThreadInfo(uint idThread, ref GUITHREADINFO lpgui);
        [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();

        [StructLayout(LayoutKind.Sequential)]
        public struct GUITHREADINFO
        {
            public uint cbSize;
            public uint flags;
            public IntPtr hwndActive;
            public IntPtr hwndFocus;
            public IntPtr hwndCapture;
            public IntPtr hwndMenuOwner;
            public IntPtr hwndMoveSize;
            public IntPtr hwndCaret;
            public RECT rcCaret;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct LASTINPUTINFO
        {
            public uint cbSize;
            public uint dwTime;
        }
    }

    class MonitorEntry
    {
        public int index;
        public string deviceName;
        public bool primary;
        public int x, y, width, height;
        public int workX, workY, workWidth, workHeight;
        public double dpiScale;
        public uint dpiX, dpiY;
    }

    class Program
    {
        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        private static readonly object OutputLock = new object();
        private static readonly DateTime StartedAt = DateTime.UtcNow;
        private static byte[] LastDiffSample = null;
        private static int LastDiffCols = 0;
        private static int LastDiffRows = 0;
        private static int LastDiffMonIdx = -1;
        private static volatile bool EmergencyTripped = false;
        private static volatile bool CheckHotkeys = true;
        private static volatile bool AutomationActive = false;
        private static long LastAgentInputTick = 0;
        private static readonly IntPtr AgentExtraTag = new IntPtr(0x53444956); // 'SDIV'
        private static readonly Dictionary<string, AutomationElement> CachedActionTargets = new Dictionary<string, AutomationElement>();
        private static int SelfPid = Process.GetCurrentProcess().Id;
#if HAS_SPEECH
        private static SpeechRecognitionEngine SpeechRec = null;
        private static SpeechSynthesizer SpeechSyn = null;
        private static readonly object SpeechLock = new object();
#endif

        private static readonly Dictionary<string, ushort> KeyMap = BuildKeyMap();

        static Dictionary<string, ushort> BuildKeyMap()
        {
            var m = new Dictionary<string, ushort>(StringComparer.OrdinalIgnoreCase);
            m["backspace"] = 0x08; m["bs"] = 0x08;
            m["tab"] = 0x09;
            m["enter"] = 0x0D; m["return"] = 0x0D;
            m["shift"] = 0x10; m["lshift"] = 0xA0; m["rshift"] = 0xA1;
            m["ctrl"] = 0x11; m["control"] = 0x11; m["lctrl"] = 0xA2; m["rctrl"] = 0xA3;
            m["alt"] = 0x12; m["menu"] = 0x12; m["lalt"] = 0xA4; m["ralt"] = 0xA5;
            m["pause"] = 0x13;
            m["capslock"] = 0x14; m["caps"] = 0x14;
            m["esc"] = 0x1B; m["escape"] = 0x1B;
            m["space"] = 0x20; m["spacebar"] = 0x20;
            m["pageup"] = 0x21; m["pgup"] = 0x21;
            m["pagedown"] = 0x22; m["pgdn"] = 0x22;
            m["end"] = 0x23;
            m["home"] = 0x24;
            m["left"] = 0x25; m["arrowleft"] = 0x25;
            m["up"] = 0x26; m["arrowup"] = 0x26;
            m["right"] = 0x27; m["arrowright"] = 0x27;
            m["down"] = 0x28; m["arrowdown"] = 0x28;
            m["printscreen"] = 0x2C; m["prtsc"] = 0x2C;
            m["insert"] = 0x2D; m["ins"] = 0x2D;
            m["delete"] = 0x2E; m["del"] = 0x2E;
            m["win"] = 0x5B; m["windows"] = 0x5B; m["meta"] = 0x5B; m["super"] = 0x5B; m["lwin"] = 0x5B;
            m["rwin"] = 0x5C;
            m["apps"] = 0x5D;
            m["numlock"] = 0x90;
            m["scrolllock"] = 0x91;
            m["mute"] = 0xAD; m["volumedown"] = 0xAE; m["volumeup"] = 0xAF;
            m["playpause"] = 0xB3; m["nexttrack"] = 0xB0; m["prevtrack"] = 0xB1;
            m["plus"] = 0xBB; m["="] = 0xBB; m["minus"] = 0xBD; m["-"] = 0xBD;
            m["comma"] = 0xBC; m[","] = 0xBC; m["period"] = 0xBE; m["."] = 0xBE;
            m["slash"] = 0xBF; m["/"] = 0xBF; m["backslash"] = 0xDC; m["\\"] = 0xDC;
            m["semicolon"] = 0xBA; m[";"] = 0xBA; m["quote"] = 0xDE; m["'"] = 0xDE;
            m["tilde"] = 0xC0; m["`"] = 0xC0;
            m["lbracket"] = 0xDB; m["["] = 0xDB; m["rbracket"] = 0xDD; m["]"] = 0xDD;
            for (int i = 1; i <= 12; i++) m["f" + i] = (ushort)(0x6F + i);
            for (char c = 'a'; c <= 'z'; c++) m[c.ToString()] = (ushort)(0x41 + (c - 'a'));
            for (char c = '0'; c <= '9'; c++) m[c.ToString()] = (ushort)(0x30 + (c - '0'));
            return m;
        }

        [STAThread]
        static void Main(string[] args)
        {
            try
            {
                // Per-Monitor V2 DPI awareness so coordinates match real physical pixels
                if (!Win32.SetProcessDpiAwarenessContext(new IntPtr(-4)))
                {
                    Win32.SetProcessDPIAware();
                }
            }
            catch
            {
                try { Win32.SetProcessDPIAware(); } catch { }
            }

            Console.InputEncoding = new UTF8Encoding(false);
            Console.OutputEncoding = new UTF8Encoding(false);

            // Background watcher for physical emergency-stop combo (Ctrl+Alt+Shift+Esc)
            var hotkeyThread = new Thread(EmergencyWatcher);
            hotkeyThread.IsBackground = true;
            hotkeyThread.Start();

            // Announce readiness on stdout
            WriteJson(new Dictionary<string, object>
            {
                { "event", "ready" },
                { "version", "1.0.0" },
                { "ocrAvailable", IsWinRtOcrAvailable() },
                { "ocrLanguage", GetOcrLanguage() }
            });

            string line;
            while ((line = Console.ReadLine()) != null)
            {
                line = line.Trim();
                if (line.Length == 0) continue;

                object reqId = null;
                try
                {
                    var req = Json.Deserialize<Dictionary<string, object>>(line);
                    if (req == null) continue;
                    if (req.ContainsKey("id")) reqId = req["id"];
                    string cmd = req.ContainsKey("cmd") && req["cmd"] != null ? req["cmd"].ToString() : "";
                    var p = (req.ContainsKey("params") && req["params"] is Dictionary<string, object>)
                        ? (Dictionary<string, object>)req["params"]
                        : new Dictionary<string, object>();

                    object result = Dispatch(cmd, p);
                    WriteJson(new Dictionary<string, object>
                    {
                        { "id", reqId },
                        { "ok", true },
                        { "data", result }
                    });
                }
                catch (Exception ex)
                {
                    WriteJson(new Dictionary<string, object>
                    {
                        { "id", reqId },
                        { "ok", false },
                        { "error", ex.Message }
                    });
                }
            }
            CheckHotkeys = false;
        }

        static void EmergencyWatcher()
        {
            bool wasCombo = false;
            bool wasEsc = false;
            long lastEscMs = 0;
            uint prevInputTime = 0;
            var lii = new Win32.LASTINPUTINFO();
            lii.cbSize = (uint)Marshal.SizeOf(typeof(Win32.LASTINPUTINFO));
            if (Win32.GetLastInputInfo(ref lii)) prevInputTime = lii.dwTime;

            while (CheckHotkeys)
            {
                bool ctrl = (Win32.GetAsyncKeyState(0x11) & 0x8000) != 0;
                bool alt = (Win32.GetAsyncKeyState(0x12) & 0x8000) != 0;
                bool shift = (Win32.GetAsyncKeyState(0x10) & 0x8000) != 0;
                bool esc = (Win32.GetAsyncKeyState(0x1B) & 0x8000) != 0;
                bool combo = ctrl && alt && shift && esc;
                if (combo && !wasCombo)
                {
                    EmergencyTripped = true;
                    AutomationActive = false;
                    WriteJson(new Dictionary<string, object>
                    {
                        { "event", "emergency_stop" },
                        { "source", "native_hotkey_ctrl_alt_shift_esc" }
                    });
                }
                wasCombo = combo;

                // Double-Esc within 750ms immediately stops automation/AI (Freefall & OpenSky convention)
                long nowMs = Environment.TickCount & 0x7FFFFFFF;
                if (esc && !ctrl && !alt && !shift && !wasEsc)
                {
                    if (nowMs - lastEscMs > 80 && nowMs - lastEscMs < 750)
                    {
                        EmergencyTripped = true;
                        AutomationActive = false;
                        WriteJson(new Dictionary<string, object>
                        {
                            { "event", "emergency_stop" },
                            { "source", "double_esc" }
                        });
                        lastEscMs = 0;
                    }
                    else
                    {
                        lastEscMs = nowMs;
                    }
                }
                wasEsc = esc;

                // Detect explicit user key/button takeover ONLY during active SendInput sequences (never on mouse hover!)
                if (AutomationActive)
                {
                    long sinceAgent = (Environment.TickCount & 0x7FFFFFFF) - Interlocked.Read(ref LastAgentInputTick);
                    if (sinceAgent > 350)
                    {
                        bool userBtn = ((Win32.GetAsyncKeyState(0x01) & 0x8000) != 0) ||
                                       ((Win32.GetAsyncKeyState(0x02) & 0x8000) != 0);
                        bool userKey = false;
                        if (!userBtn)
                        {
                            for (int vk = 0x30; vk <= 0x5A; vk++)
                            {
                                if ((Win32.GetAsyncKeyState(vk) & 0x8000) != 0) { userKey = true; break; }
                            }
                        }
                        if (userBtn || userKey)
                        {
                            AutomationActive = false;
                            WriteJson(new Dictionary<string, object>
                            {
                                { "event", "user_takeover" },
                                { "source", userBtn ? "mouse_click" : "keyboard" }
                            });
                        }
                    }
                }

                Thread.Sleep(40);
            }
        }

        static void WriteJson(object obj)
        {
            string s = Json.Serialize(obj);
            lock (OutputLock)
            {
                Console.Out.WriteLine(s);
                Console.Out.Flush();
            }
        }

        static object Dispatch(string cmd, Dictionary<string, object> p)
        {
            switch (cmd)
            {
                case "ping": return HandlePing();
                case "reset_emergency": EmergencyTripped = false; return new Dictionary<string, object> { { "reset", true } };
                case "get_monitors": return HandleGetMonitors();
                case "capture_screen": return HandleCaptureScreen(p);
                case "detect_change": return HandleDetectChange(p);
                case "compare_images": return HandleCompareImages(p);
                case "get_active_window": return HandleGetActiveWindow();
                case "list_windows": return HandleListWindows(p);
                case "window_action": return HandleWindowAction(p);
                case "arrange_windows": return HandleArrangeWindows(p);
                case "get_cursor": return HandleGetCursor();
                case "get_pixel_info": return HandleGetPixelInfo(p);
                case "mouse_move": return HandleMouseMove(p);
                case "mouse_click": return HandleMouseClick(p);
                case "mouse_drag": return HandleMouseDrag(p);
                case "mouse_scroll": return HandleMouseScroll(p);
                case "mouse_button": return HandleMouseButton(p);
                case "key_type": return HandleKeyType(p);
                case "key_hotkey": return HandleKeyHotkey(p);
                case "key_press": return HandleKeyPress(p);
                case "virtual_click": return HandleVirtualClick(p);
                case "virtual_type": return HandleVirtualType(p);
                case "virtual_scroll": return HandleVirtualScroll(p);
                case "uia_element_at": return HandleUiaElementAt(p);
                case "uia_tree": return HandleUiaTree(p);
                case "uia_find": return HandleUiaFind(p);
                case "uia_actionable": return HandleUiaActionable(p);
                case "uia_invoke": return HandleUiaInvoke(p);
                case "uia_click_by_name": return HandleUiaClickByName(p);
                case "uia_find_field": return HandleUiaFindField(p);
                case "detect_dialogs": return HandleDetectDialogs();
                case "set_automation_active":
                    MarkAgentInput();
                    AutomationActive = GetBool(p, "active", false);
                    return new Dictionary<string, object> { { "active", AutomationActive } };
                case "set_self_pid": SelfPid = GetInt(p, "pid", SelfPid); return new Dictionary<string, object> { { "pid", SelfPid } };
                case "speech_status": return HandleSpeechStatus();
                case "speech_start": return HandleSpeechStart(p);
                case "speech_stop": return HandleSpeechStop();
                case "speak_text": return HandleSpeakText(p);
                case "speak_stop": return HandleSpeakStop();
                case "mic_status": return HandleMicStatus();
                case "mic_unmute": return HandleMicUnmute();
                case "ocr_screen": return HandleOcrScreen(p);
                case "detect_visual_elements": return HandleDetectVisualElements(p);
                case "list_apps": return HandleListApps();
                case "launch_app": return HandleLaunchApp(p);
                case "shutdown": Environment.Exit(0); return null;
                default: throw new InvalidOperationException("Unknown engine command: " + cmd);
            }
        }

        // ---------- Helpers ----------
        static int GetInt(Dictionary<string, object> p, string k, int defVal)
        {
            if (!p.ContainsKey(k) || p[k] == null) return defVal;
            return Convert.ToInt32(p[k]);
        }

        static double GetDouble(Dictionary<string, object> p, string k, double defVal)
        {
            if (!p.ContainsKey(k) || p[k] == null) return defVal;
            return Convert.ToDouble(p[k]);
        }

        static bool GetBool(Dictionary<string, object> p, string k, bool defVal)
        {
            if (!p.ContainsKey(k) || p[k] == null) return defVal;
            return Convert.ToBoolean(p[k]);
        }

        static string GetStr(Dictionary<string, object> p, string k, string defVal)
        {
            if (!p.ContainsKey(k) || p[k] == null) return defVal;
            return p[k].ToString();
        }

        static List<MonitorEntry> GetMonitorsList()
        {
            var list = new List<MonitorEntry>();
            Win32.EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr hMon, IntPtr hdc, ref Win32.RECT rc, IntPtr data)
            {
                var mi = new Win32.MONITORINFOEX();
                mi.cbSize = Marshal.SizeOf(typeof(Win32.MONITORINFOEX));
                if (Win32.GetMonitorInfo(hMon, ref mi))
                {
                    uint dx = 96, dy = 96;
                    try { Win32.GetDpiForMonitor(hMon, 0, out dx, out dy); } catch { }
                    if (dx == 0) dx = 96;
                    if (dy == 0) dy = 96;
                    list.Add(new MonitorEntry
                    {
                        index = list.Count,
                        deviceName = mi.szDevice,
                        primary = (mi.dwFlags & 1) != 0,
                        x = mi.rcMonitor.Left,
                        y = mi.rcMonitor.Top,
                        width = mi.rcMonitor.Right - mi.rcMonitor.Left,
                        height = mi.rcMonitor.Bottom - mi.rcMonitor.Top,
                        workX = mi.rcWork.Left,
                        workY = mi.rcWork.Top,
                        workWidth = mi.rcWork.Right - mi.rcWork.Left,
                        workHeight = mi.rcWork.Bottom - mi.rcWork.Top,
                        dpiX = dx,
                        dpiY = dy,
                        dpiScale = Math.Round(dx / 96.0, 4)
                    });
                }
                return true;
            }, IntPtr.Zero);

            if (list.Count == 0)
            {
                var s = Screen.PrimaryScreen;
                list.Add(new MonitorEntry
                {
                    index = 0,
                    deviceName = s.DeviceName,
                    primary = true,
                    x = s.Bounds.X,
                    y = s.Bounds.Y,
                    width = s.Bounds.Width,
                    height = s.Bounds.Height,
                    workX = s.WorkingArea.X,
                    workY = s.WorkingArea.Y,
                    workWidth = s.WorkingArea.Width,
                    workHeight = s.WorkingArea.Height,
                    dpiX = 96,
                    dpiY = 96,
                    dpiScale = 1.0
                });
            }
            // Keep primary first for predictable index 0
            list = list.OrderByDescending(m => m.primary).ThenBy(m => m.x).ToList();
            for (int i = 0; i < list.Count; i++) list[i].index = i;
            return list;
        }

        static Dictionary<string, object> MonitorToDict(MonitorEntry m)
        {
            return new Dictionary<string, object>
            {
                { "index", m.index },
                { "deviceName", m.deviceName },
                { "primary", m.primary },
                { "bounds", new Dictionary<string, object> { { "x", m.x }, { "y", m.y }, { "width", m.width }, { "height", m.height } } },
                { "workingArea", new Dictionary<string, object> { { "x", m.workX }, { "y", m.workY }, { "width", m.workWidth }, { "height", m.workHeight } } },
                { "logicalBounds", new Dictionary<string, object> {
                    { "x", (int)Math.Round(m.x / m.dpiScale) },
                    { "y", (int)Math.Round(m.y / m.dpiScale) },
                    { "width", (int)Math.Round(m.width / m.dpiScale) },
                    { "height", (int)Math.Round(m.height / m.dpiScale) }
                }},
                { "dpiX", m.dpiX },
                { "dpiY", m.dpiY },
                { "dpiScale", m.dpiScale }
            };
        }

        static Bitmap CaptureRect(int x, int y, int w, int h, bool includeCursor)
        {
            if (w <= 0) w = 1;
            if (h <= 0) h = 1;
            IntPtr desktopHwnd = Win32.GetDesktopWindow();
            IntPtr srcDc = Win32.GetWindowDC(desktopHwnd);
            IntPtr memDc = Win32.CreateCompatibleDC(srcDc);
            IntPtr hBmp = Win32.CreateCompatibleBitmap(srcDc, w, h);
            IntPtr oldObj = Win32.SelectObject(memDc, hBmp);
            Win32.BitBlt(memDc, 0, 0, w, h, srcDc, x, y, Win32.SRCCOPY | Win32.CAPTUREBLT);

            if (includeCursor)
            {
                var ci = new Win32.CURSORINFO();
                ci.cbSize = Marshal.SizeOf(typeof(Win32.CURSORINFO));
                if (Win32.GetCursorInfo(ref ci) && ci.flags == Win32.CURSOR_SHOWING)
                {
                    Win32.ICONINFO ii;
                    int hx = 0, hy = 0;
                    if (Win32.GetIconInfo(ci.hCursor, out ii))
                    {
                        hx = ii.xHotspot;
                        hy = ii.yHotspot;
                        if (ii.hbmMask != IntPtr.Zero) Win32.DeleteObject(ii.hbmMask);
                        if (ii.hbmColor != IntPtr.Zero) Win32.DeleteObject(ii.hbmColor);
                    }
                    int cx = ci.ptScreenPos.X - x - hx;
                    int cy = ci.ptScreenPos.Y - y - hy;
                    if (cx >= -64 && cy >= -64 && cx < w + 64 && cy < h + 64)
                    {
                        Win32.DrawIconEx(memDc, cx, cy, ci.hCursor, 0, 0, 0, IntPtr.Zero, Win32.DI_NORMAL);
                    }
                }
            }

            Bitmap bmp = Image.FromHbitmap(hBmp);
            Win32.SelectObject(memDc, oldObj);
            Win32.DeleteObject(hBmp);
            Win32.DeleteDC(memDc);
            Win32.ReleaseDC(desktopHwnd, srcDc);
            return bmp;
        }

        static Bitmap ResizeIfNeeded(Bitmap src, int maxWidth)
        {
            if (maxWidth <= 0 || src.Width <= maxWidth) return src;
            double ratio = (double)maxWidth / src.Width;
            int nw = Math.Max(1, maxWidth);
            int nh = Math.Max(1, (int)Math.Round(src.Height * ratio));
            var dst = new Bitmap(nw, nh, PixelFormat.Format24bppRgb);
            using (var g = Graphics.FromImage(dst))
            {
                g.CompositingQuality = CompositingQuality.HighSpeed;
                g.InterpolationMode = InterpolationMode.Bilinear;
                g.SmoothingMode = SmoothingMode.HighSpeed;
                g.DrawImage(src, 0, 0, nw, nh);
            }
            src.Dispose();
            return dst;
        }

        static ImageCodecInfo GetJpegCodec()
        {
            var codecs = ImageCodecInfo.GetImageEncoders();
            foreach (var c in codecs)
            {
                if (c.FormatID == ImageFormat.Jpeg.Guid) return c;
            }
            return null;
        }

        static byte[] EncodeBitmap(Bitmap bmp, string format, int quality)
        {
            using (var ms = new MemoryStream())
            {
                if (string.Equals(format, "png", StringComparison.OrdinalIgnoreCase))
                {
                    bmp.Save(ms, ImageFormat.Png);
                }
                else
                {
                    var codec = GetJpegCodec();
                    if (codec != null)
                    {
                        var ep = new EncoderParameters(1);
                        ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, Math.Max(10, Math.Min(100, quality)));
                        bmp.Save(ms, codec, ep);
                    }
                    else
                    {
                        bmp.Save(ms, ImageFormat.Jpeg);
                    }
                }
                return ms.ToArray();
            }
        }

        static Bitmap BitmapFromDataUrlOrBase64(string b64)
        {
            int idx = b64.IndexOf(',');
            if (idx >= 0 && b64.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
            {
                b64 = b64.Substring(idx + 1);
            }
            byte[] bytes = Convert.FromBase64String(b64);
            using (var ms = new MemoryStream(bytes))
            using (var img = Image.FromStream(ms))
            {
                return new Bitmap(img);
            }
        }

        // ---------- Command Handlers ----------
        static object HandlePing()
        {
            var mons = GetMonitorsList();
            return new Dictionary<string, object>
            {
                { "status", "ok" },
                { "version", "1.0.0" },
                { "uptimeSec", Math.Round((DateTime.UtcNow - StartedAt).TotalSeconds, 1) },
                { "monitorCount", mons.Count },
                { "virtualScreen", new Dictionary<string, object> {
                    { "x", Win32.GetSystemMetrics(Win32.SM_XVIRTUALSCREEN) },
                    { "y", Win32.GetSystemMetrics(Win32.SM_YVIRTUALSCREEN) },
                    { "width", Win32.GetSystemMetrics(Win32.SM_CXVIRTUALSCREEN) },
                    { "height", Win32.GetSystemMetrics(Win32.SM_CYVIRTUALSCREEN) }
                }},
                { "ocrAvailable", IsWinRtOcrAvailable() },
                { "ocrLanguage", GetOcrLanguage() },
                { "emergencyTripped", EmergencyTripped },
                { "osVersion", Environment.OSVersion.VersionString }
            };
        }

        static object HandleGetMonitors()
        {
            var mons = GetMonitorsList();
            return mons.Select(MonitorToDict).ToList();
        }

        static object HandleCaptureScreen(Dictionary<string, object> p)
        {
            var mons = GetMonitorsList();
            int monIdx = GetInt(p, "monitorIndex", 0);
            if (monIdx < 0 || monIdx >= mons.Count) monIdx = 0;
            var mon = mons[monIdx];

            int rx = mon.x, ry = mon.y, rw = mon.width, rh = mon.height;
            if (p.ContainsKey("region") && p["region"] is Dictionary<string, object>)
            {
                var r = (Dictionary<string, object>)p["region"];
                rx = GetInt(r, "x", mon.x);
                ry = GetInt(r, "y", mon.y);
                rw = Math.Max(1, GetInt(r, "width", mon.width));
                rh = Math.Max(1, GetInt(r, "height", mon.height));
            }

            int maxWidth = GetInt(p, "maxWidth", 0);
            string format = GetStr(p, "format", "jpeg").ToLowerInvariant();
            int quality = GetInt(p, "quality", 78);
            bool includeCursor = GetBool(p, "includeCursor", true);

            Bitmap bmp = CaptureRect(rx, ry, rw, rh, includeCursor);
            int origW = bmp.Width, origH = bmp.Height;
            bmp = ResizeIfNeeded(bmp, maxWidth);
            int outW = bmp.Width, outH = bmp.Height;
            byte[] bytes = EncodeBitmap(bmp, format, quality);
            bmp.Dispose();

            string mime = format == "png" ? "image/png" : "image/jpeg";
            return new Dictionary<string, object>
            {
                { "dataUrl", "data:" + mime + ";base64," + Convert.ToBase64String(bytes) },
                { "format", format },
                { "width", outW },
                { "height", outH },
                { "originalWidth", origW },
                { "originalHeight", origH },
                { "captureBounds", new Dictionary<string, object> { { "x", rx }, { "y", ry }, { "width", rw }, { "height", rh } } },
                { "monitorIndex", monIdx },
                { "dpiScale", mon.dpiScale },
                { "byteSize", bytes.Length },
                { "timestamp", DateTime.UtcNow.ToString("o") }
            };
        }

        static unsafe Dictionary<string, object> ComputeDiff(Bitmap a, Bitmap b, int gridCols, int gridRows, int threshold, bool buildDiffImage)
        {
            int cw = gridCols, ch = gridRows;
            var sa = new Bitmap(cw, ch, PixelFormat.Format32bppArgb);
            var sb = new Bitmap(cw, ch, PixelFormat.Format32bppArgb);
            using (var ga = Graphics.FromImage(sa)) { ga.InterpolationMode = InterpolationMode.Bilinear; ga.DrawImage(a, 0, 0, cw, ch); }
            using (var gb = Graphics.FromImage(sb)) { gb.InterpolationMode = InterpolationMode.Bilinear; gb.DrawImage(b, 0, 0, cw, ch); }

            var ra = sa.LockBits(new Rectangle(0, 0, cw, ch), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            var rb = sb.LockBits(new Rectangle(0, 0, cw, ch), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);

            int changedCells = 0;
            bool[,] cellChanged = new bool[ch, cw];
            byte[,] cellMag = new byte[ch, cw];

            try
            {
                byte* pa = (byte*)ra.Scan0;
                byte* pb = (byte*)rb.Scan0;
                for (int y = 0; y < ch; y++)
                {
                    for (int x = 0; x < cw; x++)
                    {
                        int off = y * ra.Stride + x * 4;
                        int db = Math.Abs(pa[off] - pb[off]);
                        int dg = Math.Abs(pa[off + 1] - pb[off + 1]);
                        int dr = Math.Abs(pa[off + 2] - pb[off + 2]);
                        int diff = (dr + dg + db) / 3;
                        cellMag[y, x] = (byte)Math.Min(255, diff * 3);
                        if (diff >= threshold)
                        {
                            cellChanged[y, x] = true;
                            changedCells++;
                        }
                    }
                }
            }
            finally
            {
                sa.UnlockBits(ra);
                sb.UnlockBits(rb);
                sa.Dispose();
                sb.Dispose();
            }

            // Connected components into bounding boxes
            var regions = new List<Dictionary<string, object>>();
            bool[,] visited = new bool[ch, cw];
            int srcW = b.Width, srcH = b.Height;
            for (int y = 0; y < ch; y++)
            {
                for (int x = 0; x < cw; x++)
                {
                    if (!cellChanged[y, x] || visited[y, x]) continue;
                    int minX = x, maxX = x, minY = y, maxY = y;
                    int count = 0;
                    int sumMag = 0;
                    var q = new Queue<int[]>();
                    q.Enqueue(new int[] { x, y });
                    visited[y, x] = true;
                    while (q.Count > 0)
                    {
                        var cur = q.Dequeue();
                        int cx = cur[0], cy = cur[1];
                        count++;
                        sumMag += cellMag[cy, cx];
                        if (cx < minX) minX = cx;
                        if (cx > maxX) maxX = cx;
                        if (cy < minY) minY = cy;
                        if (cy > maxY) maxY = cy;
                        for (int dy = -1; dy <= 1; dy++)
                        {
                            for (int dx = -1; dx <= 1; dx++)
                            {
                                int nx = cx + dx, ny = cy + dy;
                                if (nx >= 0 && nx < cw && ny >= 0 && ny < ch && !visited[ny, nx] && cellChanged[ny, nx])
                                {
                                    visited[ny, nx] = true;
                                    q.Enqueue(new int[] { nx, ny });
                                }
                            }
                        }
                    }
                    if (count >= 1 && regions.Count < 40)
                    {
                        regions.Add(new Dictionary<string, object>
                        {
                            { "x", (int)Math.Round(minX * (double)srcW / cw) },
                            { "y", (int)Math.Round(minY * (double)srcH / ch) },
                            { "width", (int)Math.Round((maxX - minX + 1) * (double)srcW / cw) },
                            { "height", (int)Math.Round((maxY - minY + 1) * (double)srcH / ch) },
                            { "intensity", Math.Round(sumMag / (double)(count * 255.0), 3) }
                        });
                    }
                }
            }

            string diffDataUrl = null;
            if (buildDiffImage)
            {
                int dw = Math.Min(960, b.Width);
                int dh = Math.Max(1, (int)Math.Round(b.Height * ((double)dw / b.Width)));
                using (var dbmp = new Bitmap(dw, dh, PixelFormat.Format24bppRgb))
                {
                    using (var g = Graphics.FromImage(dbmp))
                    {
                        g.DrawImage(b, 0, 0, dw, dh);
                        // Dim base slightly
                        using (var dim = new SolidBrush(Color.FromArgb(145, 7, 17, 32)))
                        {
                            g.FillRectangle(dim, 0, 0, dw, dh);
                        }
                        float cellW = (float)dw / cw;
                        float cellH = (float)dh / ch;
                        for (int y = 0; y < ch; y++)
                        {
                            for (int x = 0; x < cw; x++)
                            {
                                if (cellChanged[y, x])
                                {
                                    int mag = cellMag[y, x];
                                    Color c = mag > 160
                                        ? Color.FromArgb(190, 255, 77, 109)
                                        : Color.FromArgb(165, 44, 230, 245);
                                    using (var br = new SolidBrush(c))
                                    {
                                        g.FillRectangle(br, x * cellW, y * cellH, cellW + 0.5f, cellH + 0.5f);
                                    }
                                }
                            }
                        }
                        using (var pen = new Pen(Color.FromArgb(240, 44, 230, 245), 1.5f))
                        {
                            foreach (var r in regions)
                            {
                                float rx = Convert.ToSingle(r["x"]) * dw / srcW;
                                float ry = Convert.ToSingle(r["y"]) * dh / srcH;
                                float rw = Convert.ToSingle(r["width"]) * dw / srcW;
                                float rh = Convert.ToSingle(r["height"]) * dh / srcH;
                                g.DrawRectangle(pen, rx, ry, rw, rh);
                            }
                        }
                    }
                    byte[] dBytes = EncodeBitmap(dbmp, "jpeg", 80);
                    diffDataUrl = "data:image/jpeg;base64," + Convert.ToBase64String(dBytes);
                }
            }

            return new Dictionary<string, object>
            {
                { "changePercent", Math.Round(changedCells * 100.0 / (cw * ch), 2) },
                { "changedCells", changedCells },
                { "totalCells", cw * ch },
                { "changedRegions", regions },
                { "diffImage", diffDataUrl },
                { "width", srcW },
                { "height", srcH },
                { "timestamp", DateTime.UtcNow.ToString("o") }
            };
        }

        static unsafe object HandleDetectChange(Dictionary<string, object> p)
        {
            var mons = GetMonitorsList();
            int monIdx = GetInt(p, "monitorIndex", 0);
            if (monIdx < 0 || monIdx >= mons.Count) monIdx = 0;
            var mon = mons[monIdx];
            int threshold = GetInt(p, "threshold", 18);
            bool reset = GetBool(p, "reset", false);

            int cw = 80, ch = 45;
            Bitmap bmp = CaptureRect(mon.x, mon.y, mon.width, mon.height, false);
            var sampleBmp = new Bitmap(cw, ch, PixelFormat.Format24bppRgb);
            using (var g = Graphics.FromImage(sampleBmp)) { g.InterpolationMode = InterpolationMode.Bilinear; g.DrawImage(bmp, 0, 0, cw, ch); }
            bmp.Dispose();

            byte[] cur = new byte[cw * ch * 3];
            var bd = sampleBmp.LockBits(new Rectangle(0, 0, cw, ch), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
            try
            {
                byte* ptr = (byte*)bd.Scan0;
                for (int y = 0; y < ch; y++)
                {
                    for (int x = 0; x < cw; x++)
                    {
                        int srcOff = y * bd.Stride + x * 3;
                        int dstOff = (y * cw + x) * 3;
                        cur[dstOff] = ptr[srcOff];
                        cur[dstOff + 1] = ptr[srcOff + 1];
                        cur[dstOff + 2] = ptr[srcOff + 2];
                    }
                }
            }
            finally
            {
                sampleBmp.UnlockBits(bd);
                sampleBmp.Dispose();
            }

            if (reset || LastDiffSample == null || LastDiffMonIdx != monIdx || LastDiffCols != cw || LastDiffRows != ch)
            {
                LastDiffSample = cur;
                LastDiffCols = cw;
                LastDiffRows = ch;
                LastDiffMonIdx = monIdx;
                return new Dictionary<string, object>
                {
                    { "changePercent", 0.0 },
                    { "changedRegions", new List<object>() },
                    { "baselineSet", true },
                    { "timestamp", DateTime.UtcNow.ToString("o") }
                };
            }

            int changed = 0;
            bool[,] grid = new bool[ch, cw];
            for (int y = 0; y < ch; y++)
            {
                for (int x = 0; x < cw; x++)
                {
                    int off = (y * cw + x) * 3;
                    int d = (Math.Abs(cur[off] - LastDiffSample[off])
                           + Math.Abs(cur[off + 1] - LastDiffSample[off + 1])
                           + Math.Abs(cur[off + 2] - LastDiffSample[off + 2])) / 3;
                    if (d >= threshold) { grid[y, x] = true; changed++; }
                }
            }
            LastDiffSample = cur;

            var regions = new List<Dictionary<string, object>>();
            bool[,] vis = new bool[ch, cw];
            for (int y = 0; y < ch; y++)
            {
                for (int x = 0; x < cw; x++)
                {
                    if (!grid[y, x] || vis[y, x]) continue;
                    int minX = x, maxX = x, minY = y, maxY = y;
                    var q = new Queue<int[]>();
                    q.Enqueue(new int[] { x, y });
                    vis[y, x] = true;
                    while (q.Count > 0)
                    {
                        var c = q.Dequeue();
                        if (c[0] < minX) minX = c[0];
                        if (c[0] > maxX) maxX = c[0];
                        if (c[1] < minY) minY = c[1];
                        if (c[1] > maxY) maxY = c[1];
                        for (int dy = -1; dy <= 1; dy++)
                            for (int dx = -1; dx <= 1; dx++)
                            {
                                int nx = c[0] + dx, ny = c[1] + dy;
                                if (nx >= 0 && nx < cw && ny >= 0 && ny < ch && !vis[ny, nx] && grid[ny, nx])
                                {
                                    vis[ny, nx] = true;
                                    q.Enqueue(new int[] { nx, ny });
                                }
                            }
                    }
                    if (regions.Count < 25)
                    {
                        regions.Add(new Dictionary<string, object>
                        {
                            { "x", mon.x + (int)Math.Round(minX * (double)mon.width / cw) },
                            { "y", mon.y + (int)Math.Round(minY * (double)mon.height / ch) },
                            { "width", (int)Math.Round((maxX - minX + 1) * (double)mon.width / cw) },
                            { "height", (int)Math.Round((maxY - minY + 1) * (double)mon.height / ch) }
                        });
                    }
                }
            }

            return new Dictionary<string, object>
            {
                { "changePercent", Math.Round(changed * 100.0 / (cw * ch), 2) },
                { "changedRegions", regions },
                { "baselineSet", false },
                { "timestamp", DateTime.UtcNow.ToString("o") }
            };
        }

        static object HandleCompareImages(Dictionary<string, object> p)
        {
            string aStr = GetStr(p, "imageA", "");
            string bStr = GetStr(p, "imageB", "");
            int threshold = GetInt(p, "threshold", 16);
            if (aStr.Length == 0 || bStr.Length == 0) throw new ArgumentException("imageA and imageB are required");
            using (var ba = BitmapFromDataUrlOrBase64(aStr))
            using (var bb = BitmapFromDataUrlOrBase64(bStr))
            {
                return ComputeDiff(ba, bb, 96, 54, threshold, true);
            }
        }

        static Win32.RECT GetTrueWindowRect(IntPtr hwnd)
        {
            Win32.RECT r;
            int hr = Win32.DwmGetWindowAttribute(hwnd, Win32.DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(Win32.RECT)));
            if (hr != 0)
            {
                Win32.GetWindowRect(hwnd, out r);
            }
            return r;
        }

        static Dictionary<string, object> DescribeWindow(IntPtr hwnd, IntPtr fgHwnd, int zOrder)
        {
            int len = Win32.GetWindowTextLength(hwnd);
            var sbTitle = new StringBuilder(Math.Max(1, len + 2));
            Win32.GetWindowText(hwnd, sbTitle, sbTitle.Capacity);
            string title = sbTitle.ToString();

            var sbClass = new StringBuilder(256);
            Win32.GetClassName(hwnd, sbClass, sbClass.Capacity);
            string className = sbClass.ToString();

            uint pid = 0;
            Win32.GetWindowThreadProcessId(hwnd, out pid);
            string procName = "";
            string exePath = "";
            try
            {
                var proc = Process.GetProcessById((int)pid);
                procName = proc.ProcessName;
                try { exePath = proc.MainModule.FileName; } catch { }
            }
            catch { }

            var r = GetTrueWindowRect(hwnd);
            string state = Win32.IsIconic(hwnd) ? "minimized" : (Win32.IsZoomed(hwnd) ? "maximized" : "normal");

            return new Dictionary<string, object>
            {
                { "hwnd", hwnd.ToInt64().ToString() },
                { "title", title },
                { "processName", procName },
                { "pid", pid },
                { "exePath", exePath },
                { "className", className },
                { "bounds", new Dictionary<string, object>
                    {
                        { "x", r.Left },
                        { "y", r.Top },
                        { "width", Math.Max(0, r.Right - r.Left) },
                        { "height", Math.Max(0, r.Bottom - r.Top) }
                    }
                },
                { "state", state },
                { "isForeground", hwnd == fgHwnd },
                { "zOrder", zOrder }
            };
        }

        static bool IsPasswordElementFocused()
        {
            try
            {
                var el = AutomationElement.FocusedElement;
                if (el != null) return el.Current.IsPassword;
            }
            catch { }
            return false;
        }

        static object HandleGetActiveWindow()
        {
            IntPtr fg = Win32.GetForegroundWindow();
            if (fg == IntPtr.Zero) return null;
            var d = DescribeWindow(fg, fg, 0);
            d["isPasswordFocused"] = IsPasswordElementFocused();
            return d;
        }

        static object HandleListWindows(Dictionary<string, object> p)
        {
            bool includeUntitled = GetBool(p, "includeUntitled", false);
            IntPtr fg = Win32.GetForegroundWindow();
            var list = new List<Dictionary<string, object>>();
            int z = 0;

            Win32.EnumWindows(delegate(IntPtr hwnd, IntPtr lp)
            {
                if (!Win32.IsWindowVisible(hwnd)) return true;
                int cloaked = 0;
                try { Win32.DwmGetWindowAttribute(hwnd, Win32.DWMWA_CLOAKED, out cloaked, sizeof(int)); } catch { }
                if (cloaked != 0) return true;

                int exStyle = Win32.GetWindowLong(hwnd, Win32.GWL_EXSTYLE);
                if ((exStyle & Win32.WS_EX_TOOLWINDOW) != 0 && (exStyle & Win32.WS_EX_APPWINDOW) == 0) return true;

                int len = Win32.GetWindowTextLength(hwnd);
                if (!includeUntitled && len == 0) return true;

                var r = GetTrueWindowRect(hwnd);
                if (!Win32.IsIconic(hwnd) && ((r.Right - r.Left) < 50 || (r.Bottom - r.Top) < 30)) return true;

                var info = DescribeWindow(hwnd, fg, z++);
                string cls = info["className"].ToString();
                if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Windows.UI.Core.CoreWindow")
                {
                    if (info["title"].ToString() != "Windows Input Experience") return true;
                }
                list.Add(info);
                return true;
            }, IntPtr.Zero);

            return list;
        }

        static IntPtr ParseHwnd(string s)
        {
            long val;
            if (!long.TryParse(s, out val)) throw new ArgumentException("Invalid hwnd: " + s);
            return new IntPtr(val);
        }

        static object HandleWindowAction(Dictionary<string, object> p)
        {
            string hwndStr = GetStr(p, "hwnd", "");
            if (hwndStr.Length == 0) throw new ArgumentException("hwnd is required");
            IntPtr hwnd = ParseHwnd(hwndStr);
            if (!Win32.IsWindow(hwnd)) throw new InvalidOperationException("Window no longer exists");
            string action = GetStr(p, "action", "focus").ToLowerInvariant();

            switch (action)
            {
                case "focus":
                    if (Win32.IsIconic(hwnd)) Win32.ShowWindow(hwnd, Win32.SW_RESTORE);
                    IntPtr curFg = Win32.GetForegroundWindow();
                    uint fgPidTmp = 0, tgtPidTmp = 0;
                    uint fgTid = curFg != IntPtr.Zero ? Win32.GetWindowThreadProcessId(curFg, out fgPidTmp) : 0;
                    uint tgtTid = Win32.GetWindowThreadProcessId(hwnd, out tgtPidTmp);
                    uint selfTid = Win32.GetCurrentThreadId();
                    bool attachedFg = false, attachedTgt = false;
                    try
                    {
                        if (fgTid != 0 && fgTid != selfTid) attachedFg = Win32.AttachThreadInput(selfTid, fgTid, true);
                        if (tgtTid != 0 && tgtTid != selfTid) attachedTgt = Win32.AttachThreadInput(selfTid, tgtTid, true);
                        Win32.BringWindowToTop(hwnd);
                        Win32.SetForegroundWindow(hwnd);
                    }
                    finally
                    {
                        if (attachedTgt) Win32.AttachThreadInput(selfTid, tgtTid, false);
                        if (attachedFg) Win32.AttachThreadInput(selfTid, fgTid, false);
                    }
                    break;
                case "minimize":
                    Win32.ShowWindow(hwnd, Win32.SW_SHOWMINIMIZED);
                    break;
                case "maximize":
                    Win32.ShowWindow(hwnd, Win32.SW_SHOWMAXIMIZED);
                    break;
                case "restore":
                    Win32.ShowWindow(hwnd, Win32.SW_RESTORE);
                    break;
                case "close":
                    Win32.PostMessage(hwnd, Win32.WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                    break;
                case "move_resize":
                    if (Win32.IsZoomed(hwnd) || Win32.IsIconic(hwnd)) Win32.ShowWindow(hwnd, Win32.SW_RESTORE);
                    int x = GetInt(p, "x", 0);
                    int y = GetInt(p, "y", 0);
                    int w = Math.Max(100, GetInt(p, "width", 800));
                    int h = Math.Max(80, GetInt(p, "height", 600));
                    Win32.SetWindowPos(hwnd, IntPtr.Zero, x, y, w, h, Win32.SWP_NOZORDER | Win32.SWP_NOACTIVATE);
                    break;
                default:
                    throw new ArgumentException("Unknown window action: " + action);
            }
            return new Dictionary<string, object> { { "ok", true }, { "hwnd", hwndStr }, { "action", action } };
        }

        static object HandleArrangeWindows(Dictionary<string, object> p)
        {
            string layout = GetStr(p, "layout", "side_by_side").ToLowerInvariant();
            var mons = GetMonitorsList();
            int monIdx = GetInt(p, "monitorIndex", 0);
            if (monIdx < 0 || monIdx >= mons.Count) monIdx = 0;
            var mon = mons[monIdx];

            var hwnds = new List<IntPtr>();
            if (p.ContainsKey("hwnds") && p["hwnds"] is ArrayList)
            {
                foreach (object o in (ArrayList)p["hwnds"])
                {
                    if (o != null)
                    {
                        var h = ParseHwnd(o.ToString());
                        if (Win32.IsWindow(h)) hwnds.Add(h);
                    }
                }
            }
            else
            {
                var wins = (List<Dictionary<string, object>>)HandleListWindows(new Dictionary<string, object>());
                foreach (var w in wins)
                {
                    string proc = w["processName"].ToString().ToLowerInvariant();
                    string title = w["title"].ToString();
                    if (title.StartsWith("Screen Dive", StringComparison.OrdinalIgnoreCase)) continue;
                    if (w["state"].ToString() == "minimized") continue;
                    if (proc == "applicationframehost" && title.Length == 0) continue;
                    hwnds.Add(ParseHwnd(w["hwnd"].ToString()));
                    if (hwnds.Count >= 6) break;
                }
            }

            if (hwnds.Count == 0) return new Dictionary<string, object> { { "arranged", 0 } };
            int wx = mon.workX, wy = mon.workY, ww = mon.workWidth, wh = mon.workHeight;
            int gap = 8;

            for (int i = 0; i < hwnds.Count; i++)
            {
                IntPtr h = hwnds[i];
                if (Win32.IsZoomed(h) || Win32.IsIconic(h)) Win32.ShowWindow(h, Win32.SW_RESTORE);
                int tx = wx, ty = wy, tw = ww, th = wh;
                if (layout == "side_by_side")
                {
                    int n = hwnds.Count;
                    tw = (ww - gap * (n + 1)) / n;
                    tx = wx + gap + i * (tw + gap);
                    ty = wy + gap;
                    th = wh - gap * 2;
                }
                else if (layout == "stack_vertical")
                {
                    int n = hwnds.Count;
                    th = (wh - gap * (n + 1)) / n;
                    tx = wx + gap;
                    ty = wy + gap + i * (th + gap);
                    tw = ww - gap * 2;
                }
                else if (layout == "grid")
                {
                    int cols = (int)Math.Ceiling(Math.Sqrt(hwnds.Count));
                    int rows = (int)Math.Ceiling((double)hwnds.Count / cols);
                    int col = i % cols;
                    int row = i / cols;
                    tw = (ww - gap * (cols + 1)) / cols;
                    th = (wh - gap * (rows + 1)) / rows;
                    tx = wx + gap + col * (tw + gap);
                    ty = wy + gap + row * (th + gap);
                }
                else if (layout == "focus_sidebar")
                {
                    if (i == 0)
                    {
                        tx = wx + gap;
                        ty = wy + gap;
                        tw = hwnds.Count == 1 ? ww - gap * 2 : (int)(ww * 0.65) - gap;
                        th = wh - gap * 2;
                    }
                    else
                    {
                        int sideCount = hwnds.Count - 1;
                        int sideX = wx + (int)(ww * 0.65) + gap;
                        int sideW = ww - (int)(ww * 0.65) - gap * 2;
                        th = (wh - gap * (sideCount + 1)) / sideCount;
                        tx = sideX;
                        ty = wy + gap + (i - 1) * (th + gap);
                        tw = sideW;
                    }
                }
                else // cascade
                {
                    tw = Math.Max(480, (int)(ww * 0.68));
                    th = Math.Max(360, (int)(wh * 0.72));
                    tx = wx + 24 + i * 38;
                    ty = wy + 24 + i * 34;
                }
                Win32.SetWindowPos(h, IntPtr.Zero, tx, ty, tw, th, Win32.SWP_NOZORDER | Win32.SWP_NOACTIVATE);
            }
            return new Dictionary<string, object> { { "arranged", hwnds.Count }, { "layout", layout } };
        }

        static object HandleGetCursor()
        {
            Win32.POINT pt;
            Win32.GetCursorPos(out pt);
            var mons = GetMonitorsList();
            double scale = mons.Count > 0 ? mons[0].dpiScale : 1.0;
            foreach (var m in mons)
            {
                if (pt.X >= m.x && pt.X < m.x + m.width && pt.Y >= m.y && pt.Y < m.y + m.height)
                {
                    scale = m.dpiScale;
                    break;
                }
            }
            return new Dictionary<string, object>
            {
                { "x", pt.X },
                { "y", pt.Y },
                { "logicalX", (int)Math.Round(pt.X / scale) },
                { "logicalY", (int)Math.Round(pt.Y / scale) },
                { "dpiScale", scale }
            };
        }

        static object HandleGetPixelInfo(Dictionary<string, object> p)
        {
            Win32.POINT pt;
            Win32.GetCursorPos(out pt);
            int x = GetInt(p, "x", pt.X);
            int y = GetInt(p, "y", pt.Y);
            int patch = 11;
            int half = patch / 2;
            using (var bmp = CaptureRect(x - half, y - half, patch, patch, false))
            {
                Color c = bmp.GetPixel(half, half);
                string hex = string.Format("#{0:X2}{1:X2}{2:X2}", c.R, c.G, c.B);
                var grid = new List<List<string>>();
                for (int py = 0; py < patch; py++)
                {
                    var row = new List<string>();
                    for (int px = 0; px < patch; px++)
                    {
                        Color pc = bmp.GetPixel(px, py);
                        row.Add(string.Format("#{0:X2}{1:X2}{2:X2}", pc.R, pc.G, pc.B));
                    }
                    grid.Add(row);
                }
                return new Dictionary<string, object>
                {
                    { "x", x },
                    { "y", y },
                    { "hex", hex },
                    { "rgb", new Dictionary<string, object> { { "r", c.R }, { "g", c.G }, { "b", c.B } } },
                    { "patch", grid }
                };
            }
        }

        // ---------- Input Engine (SendInput) ----------
        static void AssertNotEmergency()
        {
            if (EmergencyTripped)
            {
                throw new InvalidOperationException("EMERGENCY_STOP_ACTIVE: Reset emergency stop to resume input.");
            }
        }

        static void MoveCursorSmooth(int targetX, int targetY, int durationMs)
        {
            Win32.POINT start;
            Win32.GetCursorPos(out start);
            int steps = Math.Max(4, Math.Min(45, durationMs / 10));
            for (int i = 1; i <= steps; i++)
            {
                if (EmergencyTripped) return;
                double t = (double)i / steps;
                // Ease-out cubic
                double eased = 1.0 - Math.Pow(1.0 - t, 3);
                int nx = (int)Math.Round(start.X + (targetX - start.X) * eased);
                int ny = (int)Math.Round(start.Y + (targetY - start.Y) * eased);
                Win32.SetCursorPos(nx, ny);
                Thread.Sleep(Math.Max(1, durationMs / steps));
            }
        }

        static void MarkAgentInput()
        {
            Interlocked.Exchange(ref LastAgentInputTick, Environment.TickCount & 0x7FFFFFFF);
        }

        static void SendMouseFlags(uint flags, int mouseData)
        {
            MarkAgentInput();
            var inp = new Win32.INPUT[1];
            inp[0].type = Win32.INPUT_MOUSE;
            inp[0].U.mi.dwFlags = flags;
            inp[0].U.mi.mouseData = mouseData;
            inp[0].U.mi.dwExtraInfo = AgentExtraTag;
            Win32.SendInput(1, inp, Marshal.SizeOf(typeof(Win32.INPUT)));
        }

        static object HandleMouseMove(Dictionary<string, object> p)
        {
            AssertNotEmergency();
            int x = GetInt(p, "x", 0);
            int y = GetInt(p, "y", 0);
            bool smooth = GetBool(p, "smooth", false);
            int dur = GetInt(p, "durationMs", 180);
            if (smooth) MoveCursorSmooth(x, y, dur);
            else Win32.SetCursorPos(x, y);
            return new Dictionary<string, object> { { "x", x }, { "y", y } };
        }

        static object HandleMouseClick(Dictionary<string, object> p)
        {
            AssertNotEmergency();
            Win32.POINT cur;
            Win32.GetCursorPos(out cur);
            int x = GetInt(p, "x", cur.X);
            int y = GetInt(p, "y", cur.Y);
            string button = GetStr(p, "button", "left").ToLowerInvariant();
            bool doubleClick = GetBool(p, "doubleClick", false);
            bool smooth = GetBool(p, "smooth", true);
            bool restoreCursor = GetBool(p, "restoreCursor", false);
            int dur = Math.Max(0, Math.Min(1200, GetInt(p, "durationMs", 160)));

            if (smooth && !restoreCursor && dur > 0) MoveCursorSmooth(x, y, dur);
            else
            {
                MarkAgentInput();
                Win32.SetCursorPos(x, y);
            }
            Thread.Sleep(25);
            AssertNotEmergency();

            uint down = Win32.MOUSEEVENTF_LEFTDOWN, up = Win32.MOUSEEVENTF_LEFTUP;
            if (button == "right") { down = Win32.MOUSEEVENTF_RIGHTDOWN; up = Win32.MOUSEEVENTF_RIGHTUP; }
            else if (button == "middle") { down = Win32.MOUSEEVENTF_MIDDLEDOWN; up = Win32.MOUSEEVENTF_MIDDLEUP; }

            int clicks = doubleClick ? 2 : 1;
            for (int i = 0; i < clicks; i++)
            {
                SendMouseFlags(down, 0);
                Thread.Sleep(18);
                SendMouseFlags(up, 0);
                if (i + 1 < clicks) Thread.Sleep(45);
            }

            if (restoreCursor)
            {
                Thread.Sleep(18);
                MarkAgentInput();
                Win32.SetCursorPos(cur.X, cur.Y);
            }

            return new Dictionary<string, object> { { "x", x }, { "y", y }, { "button", button }, { "doubleClick", doubleClick }, { "restored", restoreCursor } };
        }

        static object HandleMouseButton(Dictionary<string, object> p)
        {
            AssertNotEmergency();
            string button = GetStr(p, "button", "left").ToLowerInvariant();
            bool isDown = GetBool(p, "down", true);
            uint flag;
            if (button == "right") flag = isDown ? Win32.MOUSEEVENTF_RIGHTDOWN : Win32.MOUSEEVENTF_RIGHTUP;
            else if (button == "middle") flag = isDown ? Win32.MOUSEEVENTF_MIDDLEDOWN : Win32.MOUSEEVENTF_MIDDLEUP;
            else flag = isDown ? Win32.MOUSEEVENTF_LEFTDOWN : Win32.MOUSEEVENTF_LEFTUP;
            SendMouseFlags(flag, 0);
            return new Dictionary<string, object> { { "button", button }, { "down", isDown } };
        }

        static object HandleMouseDrag(Dictionary<string, object> p)
        {
            AssertNotEmergency();
            int fx = GetInt(p, "fromX", 0);
            int fy = GetInt(p, "fromY", 0);
            int tx = GetInt(p, "toX", 0);
            int ty = GetInt(p, "toY", 0);
            int dur = GetInt(p, "durationMs", 360);
            string button = GetStr(p, "button", "left").ToLowerInvariant();
            uint down = button == "right" ? Win32.MOUSEEVENTF_RIGHTDOWN : Win32.MOUSEEVENTF_LEFTDOWN;
            uint up = button == "right" ? Win32.MOUSEEVENTF_RIGHTUP : Win32.MOUSEEVENTF_LEFTUP;

            Win32.SetCursorPos(fx, fy);
            Thread.Sleep(40);
            SendMouseFlags(down, 0);
            Thread.Sleep(60);
            MoveCursorSmooth(tx, ty, dur);
            Thread.Sleep(40);
            SendMouseFlags(up, 0);
            return new Dictionary<string, object> { { "fromX", fx }, { "fromY", fy }, { "toX", tx }, { "toY", ty } };
        }

        static object HandleMouseScroll(Dictionary<string, object> p)
        {
            AssertNotEmergency();
            if (p.ContainsKey("x") && p.ContainsKey("y"))
            {
                Win32.SetCursorPos(GetInt(p, "x", 0), GetInt(p, "y", 0));
                Thread.Sleep(15);
            }
            int dy = GetInt(p, "deltaY", 0);
            int dx = GetInt(p, "deltaX", 0);
            if (dy != 0) SendMouseFlags(Win32.MOUSEEVENTF_WHEEL, dy * 120);
            if (dx != 0) SendMouseFlags(Win32.MOUSEEVENTF_HWHEEL, dx * 120);
            return new Dictionary<string, object> { { "deltaX", dx }, { "deltaY", dy } };
        }

        static bool IsExtendedKey(ushort vk)
        {
            return vk == 0x21 || vk == 0x22 || vk == 0x23 || vk == 0x24 ||
                   vk == 0x25 || vk == 0x26 || vk == 0x27 || vk == 0x28 ||
                   vk == 0x2D || vk == 0x2E || vk == 0x5B || vk == 0x5C ||
                   vk == 0x5D || vk == 0xA3 || vk == 0xA5;
        }

        static void SendVk(ushort vk, bool keyUp)
        {
            MarkAgentInput();
            var inp = new Win32.INPUT[1];
            inp[0].type = Win32.INPUT_KEYBOARD;
            inp[0].U.ki.wVk = vk;
            inp[0].U.ki.wScan = (ushort)Win32.MapVirtualKey(vk, 0);
            uint flags = keyUp ? Win32.KEYEVENTF_KEYUP : 0;
            if (IsExtendedKey(vk)) flags |= Win32.KEYEVENTF_EXTENDEDKEY;
            inp[0].U.ki.dwFlags = flags;
            inp[0].U.ki.dwExtraInfo = AgentExtraTag;
            Win32.SendInput(1, inp, Marshal.SizeOf(typeof(Win32.INPUT)));
        }

        static ushort ResolveVk(string name)
        {
            if (string.IsNullOrEmpty(name)) return 0;
            string k = name.Trim();
            ushort vk;
            if (KeyMap.TryGetValue(k, out vk)) return vk;
            if (k.Length == 1)
            {
                short s = Win32.VkKeyScan(k[0]);
                if (s != -1) return (ushort)(s & 0xFF);
            }
            throw new ArgumentException("Unknown key name: " + name);
        }

        static object HandleKeyType(Dictionary<string, object> p)
        {
            AssertNotEmergency();
            string text = GetStr(p, "text", "");
            int delayMs = Math.Max(0, Math.Min(80, GetInt(p, "delayMs", 10)));
            int sentCount = 0;
            foreach (char ch in text)
            {
                if (EmergencyTripped) break;
                if (ch == '\r') continue;
                if (ch == '\n')
                {
                    SendVk(0x0D, false); Thread.Sleep(12); SendVk(0x0D, true);
                    sentCount++;
                }
                else if (ch == '\t')
                {
                    SendVk(0x09, false); Thread.Sleep(12); SendVk(0x09, true);
                    sentCount++;
                }
                else
                {
                    var inputs = new Win32.INPUT[2];
                    inputs[0].type = Win32.INPUT_KEYBOARD;
                    inputs[0].U.ki.wVk = 0;
                    inputs[0].U.ki.wScan = ch;
                    inputs[0].U.ki.dwFlags = Win32.KEYEVENTF_UNICODE;
                    inputs[0].U.ki.dwExtraInfo = AgentExtraTag;
                    inputs[1].type = Win32.INPUT_KEYBOARD;
                    inputs[1].U.ki.wVk = 0;
                    inputs[1].U.ki.wScan = ch;
                    inputs[1].U.ki.dwFlags = Win32.KEYEVENTF_UNICODE | Win32.KEYEVENTF_KEYUP;
                    inputs[1].U.ki.dwExtraInfo = AgentExtraTag;
                    MarkAgentInput();
                    uint s = Win32.SendInput(2, inputs, Marshal.SizeOf(typeof(Win32.INPUT)));
                    if (s > 0) sentCount++;
                }
                if (delayMs > 0) Thread.Sleep(delayMs);
            }
            return new Dictionary<string, object> { { "length", text.Length }, { "sentCount", sentCount } };
        }

        static object HandleKeyHotkey(Dictionary<string, object> p)
        {
            AssertNotEmergency();
            var vks = new List<ushort>();
            if (p.ContainsKey("keys") && p["keys"] is ArrayList)
            {
                foreach (object o in (ArrayList)p["keys"])
                {
                    if (o != null) vks.Add(ResolveVk(o.ToString()));
                }
            }
            if (vks.Count == 0) throw new ArgumentException("keys array is required");

            for (int i = 0; i < vks.Count; i++)
            {
                SendVk(vks[i], false);
                Thread.Sleep(15);
            }
            Thread.Sleep(40);
            for (int i = vks.Count - 1; i >= 0; i--)
            {
                SendVk(vks[i], true);
                Thread.Sleep(12);
            }
            return new Dictionary<string, object> { { "count", vks.Count } };
        }

        static object HandleKeyPress(Dictionary<string, object> p)
        {
            AssertNotEmergency();
            ushort vk = ResolveVk(GetStr(p, "key", ""));
            if (p.ContainsKey("down") && p["down"] != null)
            {
                SendVk(vk, !Convert.ToBoolean(p["down"]));
            }
            else
            {
                SendVk(vk, false);
                Thread.Sleep(20);
                SendVk(vk, true);
            }
            return new Dictionary<string, object> { { "vk", vk } };
        }

        // ---------- Cursor-Free Background Virtual Input (PostMessage to target window) ----------
        static IntPtr MakePointLParam(int x, int y)
        {
            uint packed = ((uint)(y & 0xFFFF) << 16) | (uint)(x & 0xFFFF);
            return new IntPtr((int)packed);
        }

        static object HandleVirtualClick(Dictionary<string, object> p)
        {
            AssertNotEmergency();
            int x = GetInt(p, "x", 0);
            int y = GetInt(p, "y", 0);
            string button = GetStr(p, "button", "left").ToLowerInvariant();
            bool dbl = GetBool(p, "doubleClick", false);

            IntPtr target = Win32.WindowFromPoint(new Win32.POINT { X = x, Y = y });
            if (target == IntPtr.Zero) throw new InvalidOperationException("No window under target coordinates");
            uint pid = 0;
            Win32.GetWindowThreadProcessId(target, out pid);
            if ((int)pid == SelfPid) throw new InvalidOperationException("Refusing virtual click onto Screen Dive itself");

            var clientPt = new Win32.POINT { X = x, Y = y };
            Win32.ScreenToClient(target, ref clientPt);
            IntPtr lp = MakePointLParam(clientPt.X, clientPt.Y);

            uint down = button == "right" ? Win32.WM_RBUTTONDOWN : Win32.WM_LBUTTONDOWN;
            uint up = button == "right" ? Win32.WM_RBUTTONUP : Win32.WM_LBUTTONUP;
            int wParamDown = button == "right" ? 0x0002 : 0x0001;
            int count = dbl ? 2 : 1;

            for (int i = 0; i < count; i++)
            {
                Win32.PostMessage(target, down, new IntPtr(wParamDown), lp);
                Thread.Sleep(20);
                Win32.PostMessage(target, up, IntPtr.Zero, lp);
                if (i + 1 < count) Thread.Sleep(40);
            }
            return new Dictionary<string, object> { { "x", x }, { "y", y }, { "hwnd", target.ToInt64().ToString() }, { "virtual", true } };
        }

        static object HandleVirtualType(Dictionary<string, object> p)
        {
            AssertNotEmergency();
            string text = GetStr(p, "text", "");
            IntPtr fg = Win32.GetForegroundWindow();
            if (fg == IntPtr.Zero) throw new InvalidOperationException("No target foreground window");
            uint pid = 0;
            uint tid = Win32.GetWindowThreadProcessId(fg, out pid);
            if ((int)pid == SelfPid) throw new InvalidOperationException("Focus the target window before virtual typing");

            // Resolve actual focused child control (e.g. WinUI RichEditD2DPT in Notepad or Chromium input)
            IntPtr target = fg;
            var gui = new Win32.GUITHREADINFO();
            gui.cbSize = (uint)Marshal.SizeOf(typeof(Win32.GUITHREADINFO));
            if (tid != 0 && Win32.GetGUIThreadInfo(tid, ref gui))
            {
                if (gui.hwndFocus != IntPtr.Zero) target = gui.hwndFocus;
                else if (gui.hwndCaret != IntPtr.Zero) target = gui.hwndCaret;
                else if (gui.hwndActive != IntPtr.Zero) target = gui.hwndActive;
            }

            foreach (char ch in text)
            {
                if (EmergencyTripped) break;
                if (ch == '\r') continue;
                if (ch == '\n')
                {
                    Win32.PostMessage(target, Win32.WM_KEYDOWN, new IntPtr(0x0D), new IntPtr(1));
                    Win32.PostMessage(target, Win32.WM_KEYUP, new IntPtr(0x0D), IntPtr.Zero);
                }
                else
                {
                    Win32.PostMessage(target, Win32.WM_CHAR, new IntPtr((int)ch), new IntPtr(1));
                }
                Thread.Sleep(6);
            }
            return new Dictionary<string, object> { { "length", text.Length }, { "hwnd", target.ToInt64().ToString() }, { "virtual", true } };
        }

        static object HandleVirtualScroll(Dictionary<string, object> p)
        {
            AssertNotEmergency();
            int x = GetInt(p, "x", 600);
            int y = GetInt(p, "y", 400);
            int dy = GetInt(p, "deltaY", -3);
            IntPtr target = Win32.WindowFromPoint(new Win32.POINT { X = x, Y = y });
            if (target == IntPtr.Zero) target = Win32.GetForegroundWindow();
            uint wp = ((uint)((dy * 120) & 0xFFFF) << 16);
            Win32.PostMessage(target, Win32.WM_MOUSEWHEEL, new IntPtr((int)wp), MakePointLParam(x, y));
            return new Dictionary<string, object> { { "x", x }, { "y", y }, { "deltaY", dy }, { "virtual", true } };
        }

        // ---------- Windows UI Automation ----------
        static Dictionary<string, object> SerializeUiaElement(AutomationElement el, bool includePatterns)
        {
            if (el == null) return null;
            var cur = el.Current;
            var r = cur.BoundingRectangle;
            int bx = double.IsInfinity(r.X) || double.IsNaN(r.X) ? 0 : (int)Math.Round(r.X);
            int by = double.IsInfinity(r.Y) || double.IsNaN(r.Y) ? 0 : (int)Math.Round(r.Y);
            int bw = double.IsInfinity(r.Width) || double.IsNaN(r.Width) ? 0 : Math.Max(0, (int)Math.Round(r.Width));
            int bh = double.IsInfinity(r.Height) || double.IsNaN(r.Height) ? 0 : Math.Max(0, (int)Math.Round(r.Height));

            bool isPwd = cur.IsPassword;
            string name = isPwd ? "[PROTECTED PASSWORD]" : (cur.Name ?? "");
            string val = null;
            if (isPwd)
            {
                val = "[PROTECTED PASSWORD]";
            }
            else
            {
                object vpObj;
                if (el.TryGetCurrentPattern(ValuePattern.Pattern, out vpObj))
                {
                    try { val = ((ValuePattern)vpObj).Current.Value; } catch { }
                    if (val != null && val.Length > 240) val = val.Substring(0, 240) + "...";
                }
            }

            string ctype = "";
            try { ctype = cur.ControlType != null ? cur.ControlType.ProgrammaticName.Replace("ControlType.", "") : ""; } catch { }

            var d = new Dictionary<string, object>
            {
                { "name", name },
                { "automationId", cur.AutomationId ?? "" },
                { "controlType", ctype },
                { "className", cur.ClassName ?? "" },
                { "frameworkId", cur.FrameworkId ?? "" },
                { "isEnabled", cur.IsEnabled },
                { "isOffscreen", cur.IsOffscreen },
                { "isPassword", isPwd },
                { "hasKeyboardFocus", cur.HasKeyboardFocus },
                { "processId", cur.ProcessId },
                { "bounds", new Dictionary<string, object> { { "x", bx }, { "y", by }, { "width", bw }, { "height", bh } } }
            };
            if (val != null) d["value"] = val;

            if (includePatterns)
            {
                var pats = new List<string>();
                try
                {
                    foreach (var pat in el.GetSupportedPatterns())
                    {
                        pats.Add(pat.ProgrammaticName.Replace("Identifiers.Pattern", ""));
                    }
                }
                catch { }
                d["patterns"] = pats;
            }
            return d;
        }

        static object HandleUiaElementAt(Dictionary<string, object> p)
        {
            Win32.POINT pt;
            Win32.GetCursorPos(out pt);
            int x = GetInt(p, "x", pt.X);
            int y = GetInt(p, "y", pt.Y);
            var el = AutomationElement.FromPoint(new System.Windows.Point(x, y));
            if (el == null) return null;
            return SerializeUiaElement(el, true);
        }

        static void BuildTree(AutomationElement node, int depth, int maxDepth, ref int remaining, Dictionary<string, object> outNode)
        {
            if (depth >= maxDepth || remaining <= 0) return;
            var children = new List<Dictionary<string, object>>();
            try
            {
                var child = TreeWalker.ControlViewWalker.GetFirstChild(node);
                int siblingLimit = 28;
                while (child != null && remaining > 0 && siblingLimit > 0)
                {
                    try
                    {
                        var serialized = SerializeUiaElement(child, false);
                        if (serialized != null)
                        {
                            remaining--;
                            siblingLimit--;
                            BuildTree(child, depth + 1, maxDepth, ref remaining, serialized);
                            children.Add(serialized);
                        }
                    }
                    catch { }
                    try { child = TreeWalker.ControlViewWalker.GetNextSibling(child); } catch { break; }
                }
            }
            catch { }
            if (children.Count > 0) outNode["children"] = children;
        }

        static object HandleUiaTree(Dictionary<string, object> p)
        {
            int maxDepth = Math.Max(1, Math.Min(6, GetInt(p, "maxDepth", 4)));
            int maxNodes = Math.Max(10, Math.Min(350, GetInt(p, "maxNodes", 160)));
            AutomationElement root;
            string hwndStr = GetStr(p, "hwnd", "");
            if (hwndStr.Length > 0)
            {
                root = AutomationElement.FromHandle(ParseHwnd(hwndStr));
            }
            else
            {
                IntPtr fg = Win32.GetForegroundWindow();
                root = fg != IntPtr.Zero ? AutomationElement.FromHandle(fg) : AutomationElement.RootElement;
            }
            var data = SerializeUiaElement(root, false);
            int rem = maxNodes - 1;
            BuildTree(root, 0, maxDepth, ref rem, data);
            return new Dictionary<string, object>
            {
                { "root", data },
                { "nodeCount", maxNodes - rem }
            };
        }

        static object HandleUiaFind(Dictionary<string, object> p)
        {
            string query = GetStr(p, "query", "").Trim().ToLowerInvariant();
            string ctypeFilter = GetStr(p, "controlType", "").Trim().ToLowerInvariant();
            int maxResults = Math.Max(1, Math.Min(60, GetInt(p, "maxResults", 25)));
            string hwndStr = GetStr(p, "hwnd", "");

            AutomationElement root;
            if (hwndStr.Length > 0) root = AutomationElement.FromHandle(ParseHwnd(hwndStr));
            else
            {
                IntPtr fg = Win32.GetForegroundWindow();
                root = fg != IntPtr.Zero ? AutomationElement.FromHandle(fg) : AutomationElement.RootElement;
            }

            var results = new List<Dictionary<string, object>>();
            var stack = new Stack<AutomationElement>();
            var depths = new Stack<int>();
            stack.Push(root);
            depths.Push(0);
            int visited = 0;

            while (stack.Count > 0 && results.Count < maxResults && visited < 400)
            {
                var el = stack.Pop();
                int d = depths.Pop();
                visited++;
                try
                {
                    var cur = el.Current;
                    if (cur.IsPassword) continue;
                    string name = (cur.Name ?? "").ToLowerInvariant();
                    string aid = (cur.AutomationId ?? "").ToLowerInvariant();
                    string ct = cur.ControlType != null ? cur.ControlType.ProgrammaticName.Replace("ControlType.", "").ToLowerInvariant() : "";
                    bool qMatch = query.Length == 0 || name.Contains(query) || aid.Contains(query);
                    bool tMatch = ctypeFilter.Length == 0 || ct.Contains(ctypeFilter);
                    if (qMatch && tMatch && !cur.IsOffscreen)
                    {
                        var r = cur.BoundingRectangle;
                        if (!double.IsInfinity(r.Width) && r.Width > 0 && r.Height > 0)
                        {
                            results.Add(SerializeUiaElement(el, false));
                        }
                    }
                    if (d < 5)
                    {
                        var ch = TreeWalker.ControlViewWalker.GetFirstChild(el);
                        int lim = 30;
                        while (ch != null && lim-- > 0)
                        {
                            stack.Push(ch);
                            depths.Push(d + 1);
                            try { ch = TreeWalker.ControlViewWalker.GetNextSibling(ch); } catch { break; }
                        }
                    }
                }
                catch { }
            }
            return results;
        }

        // ---------- WinRT Offline OCR ----------
        static bool IsWinRtOcrAvailable()
        {
#if HAS_WINRT_OCR
            try
            {
                var eng = OcrEngine.TryCreateFromUserProfileLanguages();
                return eng != null;
            }
            catch { return false; }
#else
            return false;
#endif
        }

        static string GetOcrLanguage()
        {
#if HAS_WINRT_OCR
            try
            {
                var eng = OcrEngine.TryCreateFromUserProfileLanguages();
                if (eng != null && eng.RecognizerLanguage != null) return eng.RecognizerLanguage.LanguageTag;
            }
            catch { }
#endif
            return "unavailable";
        }

#if HAS_WINRT_OCR
        static T AwaitWinRt<T>(Windows.Foundation.IAsyncOperation<T> op)
        {
            while (op.Status == Windows.Foundation.AsyncStatus.Started)
            {
                Thread.Sleep(4);
            }
            if (op.Status == Windows.Foundation.AsyncStatus.Error)
            {
                throw op.ErrorCode ?? new InvalidOperationException("WinRT async operation failed");
            }
            if (op.Status == Windows.Foundation.AsyncStatus.Canceled)
            {
                throw new OperationCanceledException("WinRT async operation canceled");
            }
            return op.GetResults();
        }
#endif

        static object HandleOcrScreen(Dictionary<string, object> p)
        {
#if HAS_WINRT_OCR
            var sw = Stopwatch.StartNew();
            int offsetX = 0, offsetY = 0;
            byte[] imgBytes;

            string b64 = GetStr(p, "image", "");
            if (b64.Length > 0)
            {
                using (var bmp = BitmapFromDataUrlOrBase64(b64))
                {
                    imgBytes = EncodeBitmap(bmp, "png", 100);
                }
            }
            else
            {
                var mons = GetMonitorsList();
                int monIdx = GetInt(p, "monitorIndex", 0);
                if (monIdx < 0 || monIdx >= mons.Count) monIdx = 0;
                var mon = mons[monIdx];
                int rx = mon.x, ry = mon.y, rw = mon.width, rh = mon.height;
                if (p.ContainsKey("region") && p["region"] is Dictionary<string, object>)
                {
                    var r = (Dictionary<string, object>)p["region"];
                    rx = GetInt(r, "x", mon.x);
                    ry = GetInt(r, "y", mon.y);
                    rw = Math.Max(1, GetInt(r, "width", mon.width));
                    rh = Math.Max(1, GetInt(r, "height", mon.height));
                }
                offsetX = rx;
                offsetY = ry;
                using (var bmp = CaptureRect(rx, ry, rw, rh, false))
                {
                    imgBytes = EncodeBitmap(bmp, "png", 100);
                }
            }

            OcrEngine engine = null;
            string langTag = GetStr(p, "lang", "");
            if (langTag.Length > 0)
            {
                try { engine = OcrEngine.TryCreateFromLanguage(new Language(langTag)); } catch { }
            }
            if (engine == null) engine = OcrEngine.TryCreateFromUserProfileLanguages();
            if (engine == null)
            {
                return new Dictionary<string, object>
                {
                    { "available", false },
                    { "error", "No Windows OCR language pack available" },
                    { "fullText", "" },
                    { "lines", new List<object>() }
                };
            }

            OcrResult ocrResult;
            using (var ras = new InMemoryRandomAccessStream())
            {
                using (var writer = new DataWriter(ras.GetOutputStreamAt(0)))
                {
                    writer.WriteBytes(imgBytes);
                    AwaitWinRt(writer.StoreAsync());
                    AwaitWinRt(writer.FlushAsync());
                    writer.DetachStream();
                }
                ras.Seek(0);
                var decoder = AwaitWinRt(BitmapDecoder.CreateAsync(ras));
                var softBmp = AwaitWinRt(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied));
                ocrResult = AwaitWinRt(engine.RecognizeAsync(softBmp));
            }

            var lines = new List<Dictionary<string, object>>();
            foreach (var line in ocrResult.Lines)
            {
                double minX = double.MaxValue, minY = double.MaxValue, maxX = 0, maxY = 0;
                var words = new List<Dictionary<string, object>>();
                foreach (var w in line.Words)
                {
                    var wr = w.BoundingRect;
                    if (wr.X < minX) minX = wr.X;
                    if (wr.Y < minY) minY = wr.Y;
                    if (wr.X + wr.Width > maxX) maxX = wr.X + wr.Width;
                    if (wr.Y + wr.Height > maxY) maxY = wr.Y + wr.Height;
                    words.Add(new Dictionary<string, object>
                    {
                        { "text", w.Text },
                        { "bounds", new Dictionary<string, object>
                            {
                                { "x", offsetX + (int)Math.Round(wr.X) },
                                { "y", offsetY + (int)Math.Round(wr.Y) },
                                { "width", (int)Math.Round(wr.Width) },
                                { "height", (int)Math.Round(wr.Height) }
                            }
                        }
                    });
                }
                if (words.Count == 0) continue;
                lines.Add(new Dictionary<string, object>
                {
                    { "text", line.Text },
                    { "bounds", new Dictionary<string, object>
                        {
                            { "x", offsetX + (int)Math.Round(minX) },
                            { "y", offsetY + (int)Math.Round(minY) },
                            { "width", (int)Math.Round(maxX - minX) },
                            { "height", (int)Math.Round(maxY - minY) }
                        }
                    },
                    { "words", words }
                });
            }
            sw.Stop();
            return new Dictionary<string, object>
            {
                { "available", true },
                { "language", engine.RecognizerLanguage != null ? engine.RecognizerLanguage.LanguageTag : "unknown" },
                { "fullText", ocrResult.Text ?? "" },
                { "lines", lines },
                { "lineCount", lines.Count },
                { "durationMs", sw.ElapsedMilliseconds },
                { "timestamp", DateTime.UtcNow.ToString("o") }
            };
#else
            return new Dictionary<string, object>
            {
                { "available", false },
                { "error", "Compiled without WinRT OCR metadata" },
                { "fullText", "" },
                { "lines", new List<object>() }
            };
#endif
        }

        // ---------- Lightweight Visual Region Detector (edges/blocks) ----------
        static unsafe object HandleDetectVisualElements(Dictionary<string, object> p)
        {
            var mons = GetMonitorsList();
            int monIdx = GetInt(p, "monitorIndex", 0);
            if (monIdx < 0 || monIdx >= mons.Count) monIdx = 0;
            var mon = mons[monIdx];

            int cw = 160, ch = 90;
            using (var raw = CaptureRect(mon.x, mon.y, mon.width, mon.height, false))
            using (var small = new Bitmap(cw, ch, PixelFormat.Format24bppRgb))
            {
                using (var g = Graphics.FromImage(small)) { g.InterpolationMode = InterpolationMode.Bilinear; g.DrawImage(raw, 0, 0, cw, ch); }
                var lum = new int[ch, cw];
                var bd = small.LockBits(new Rectangle(0, 0, cw, ch), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
                try
                {
                    byte* ptr = (byte*)bd.Scan0;
                    for (int y = 0; y < ch; y++)
                        for (int x = 0; x < cw; x++)
                        {
                            int off = y * bd.Stride + x * 3;
                            lum[y, x] = (ptr[off] + ptr[off + 1] * 2 + ptr[off + 2]) / 4;
                        }
                }
                finally { small.UnlockBits(bd); }

                var edge = new bool[ch, cw];
                for (int y = 1; y < ch - 1; y++)
                    for (int x = 1; x < cw - 1; x++)
                    {
                        int gx = Math.Abs(lum[y, x + 1] - lum[y, x - 1]);
                        int gy = Math.Abs(lum[y + 1, x] - lum[y - 1, x]);
                        if (gx + gy > 36) edge[y, x] = true;
                    }

                var boxes = new List<Dictionary<string, object>>();
                var vis = new bool[ch, cw];
                for (int y = 0; y < ch; y++)
                    for (int x = 0; x < cw; x++)
                    {
                        if (!edge[y, x] || vis[y, x]) continue;
                        int minX = x, maxX = x, minY = y, maxY = y, cnt = 0;
                        var q = new Queue<int[]>();
                        q.Enqueue(new int[] { x, y });
                        vis[y, x] = true;
                        while (q.Count > 0)
                        {
                            var c = q.Dequeue();
                            cnt++;
                            if (c[0] < minX) minX = c[0];
                            if (c[0] > maxX) maxX = c[0];
                            if (c[1] < minY) minY = c[1];
                            if (c[1] > maxY) maxY = c[1];
                            for (int dy = -1; dy <= 1; dy++)
                                for (int dx = -1; dx <= 1; dx++)
                                {
                                    int nx = c[0] + dx, ny = c[1] + dy;
                                    if (nx >= 0 && nx < cw && ny >= 0 && ny < ch && !vis[ny, nx] && edge[ny, nx])
                                    {
                                        vis[ny, nx] = true;
                                        q.Enqueue(new int[] { nx, ny });
                                    }
                                }
                        }
                        int rw = maxX - minX + 1;
                        int rh = maxY - minY + 1;
                        if (cnt >= 4 && rw >= 3 && rh >= 2 && rw < cw * 0.85 && rh < ch * 0.85 && boxes.Count < 80)
                        {
                            boxes.Add(new Dictionary<string, object>
                            {
                                { "x", mon.x + (int)Math.Round(minX * (double)mon.width / cw) },
                                { "y", mon.y + (int)Math.Round(minY * (double)mon.height / ch) },
                                { "width", (int)Math.Round(rw * (double)mon.width / cw) },
                                { "height", (int)Math.Round(rh * (double)mon.height / ch) },
                                { "kind", (rw <= 8 && rh <= 8) ? "icon" : (rh <= 10 ? "control" : "region") }
                            });
                        }
                    }
                return boxes;
            }
        }

        // ---------- App Launcher Discovery ----------
        static object HandleListApps()
        {
            var roots = new[]
            {
                Environment.GetFolderPath(Environment.SpecialFolder.CommonPrograms),
                Environment.GetFolderPath(Environment.SpecialFolder.Programs)
            };
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var apps = new List<Dictionary<string, object>>();
            foreach (var root in roots)
            {
                if (string.IsNullOrEmpty(root) || !Directory.Exists(root)) continue;
                try
                {
                    foreach (var file in Directory.GetFiles(root, "*.lnk", SearchOption.AllDirectories))
                    {
                        string name = Path.GetFileNameWithoutExtension(file);
                        if (name.IndexOf("uninstall", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                        if (seen.Contains(name)) continue;
                        seen.Add(name);
                        string rel = file.Substring(root.Length).TrimStart('\\', '/');
                        int slash = rel.IndexOfAny(new[] { '\\', '/' });
                        string cat = slash > 0 ? rel.Substring(0, slash) : "Apps";
                        apps.Add(new Dictionary<string, object>
                        {
                            { "name", name },
                            { "path", file },
                            { "category", cat }
                        });
                        if (apps.Count >= 120) break;
                    }
                }
                catch { }
            }
            return apps.OrderBy(a => a["name"].ToString()).ToList();
        }

        static object HandleLaunchApp(Dictionary<string, object> p)
        {
            string target = GetStr(p, "path", "").Trim();
            if (target.Length == 0) throw new ArgumentException("path is required");
            var psi = new ProcessStartInfo
            {
                FileName = target,
                UseShellExecute = true
            };
            Process.Start(psi);
            return new Dictionary<string, object> { { "launched", target } };
        }

        // ---------- Fast Cached Actionable UIA Scanner & Background Invoker (inspired by OpenSky) ----------
        static string ActionableRole(ControlType ct)
        {
            if (ct == ControlType.Button) return "button";
            if (ct == ControlType.Hyperlink) return "link";
            if (ct == ControlType.TabItem) return "tab";
            if (ct == ControlType.CheckBox) return "checkbox";
            if (ct == ControlType.RadioButton) return "radio";
            if (ct == ControlType.MenuItem) return "menuitem";
            if (ct == ControlType.ComboBox) return "dropdown";
            if (ct == ControlType.Edit) return "input";
            return null;
        }

        static object HandleUiaActionable(Dictionary<string, object> p)
        {
            int maxItems = Math.Max(8, Math.Min(48, GetInt(p, "maxItems", 40)));
            bool includeInputs = GetBool(p, "includeInputs", false);
            IntPtr fg = Win32.GetForegroundWindow();
            if (fg == IntPtr.Zero) return new Dictionary<string, object> { { "controls", new List<object>() } };

            uint fgPid = 0;
            Win32.GetWindowThreadProcessId(fg, out fgPid);
            if ((int)fgPid == SelfPid)
            {
                // Keep empty if Screen Dive itself is focused unless explicitly forced
                if (!GetBool(p, "allowSelf", false))
                {
                    return new Dictionary<string, object> { { "controls", new List<object>() }, { "selfFocused", true } };
                }
            }

            AutomationElement root = AutomationElement.FromHandle(fg);
            if (root == null) return new Dictionary<string, object> { { "controls", new List<object>() } };

            CachedActionTargets.Clear();
            var controls = new List<Dictionary<string, object>>();
            var cacheReq = new CacheRequest();
            cacheReq.Add(AutomationElement.ControlTypeProperty);
            cacheReq.Add(AutomationElement.NameProperty);
            cacheReq.Add(AutomationElement.IsEnabledProperty);
            cacheReq.Add(AutomationElement.IsPasswordProperty);
            cacheReq.Add(AutomationElement.IsOffscreenProperty);
            cacheReq.Add(AutomationElement.BoundingRectangleProperty);
            cacheReq.Add(AutomationElement.IsInvokePatternAvailableProperty);
            cacheReq.Add(AutomationElement.IsTogglePatternAvailableProperty);

            var walker = TreeWalker.ControlViewWalker;
            var sw = Stopwatch.StartNew();
            var stack = new Stack<AutomationElement>();
            var depths = new Stack<int>();
            stack.Push(root);
            depths.Push(0);
            int visited = 0;

            using (cacheReq.Activate())
            {
                while (stack.Count > 0 && controls.Count < maxItems && visited < 420 && sw.ElapsedMilliseconds < 900)
                {
                    var el = stack.Pop();
                    int d = depths.Pop();
                    visited++;
                    try
                    {
                        var cur = el.Cached;
                        if (cur.IsPassword || cur.IsOffscreen || !cur.IsEnabled) continue;

                        string role = ActionableRole(cur.ControlType);
                        var r = cur.BoundingRectangle;
                        if (role != null && (includeInputs || role != "input") &&
                            !double.IsInfinity(r.X) && !double.IsInfinity(r.Width) &&
                            r.Width >= 8 && r.Height >= 8 && r.Width <= 1400 && r.Height <= 500)
                        {
                            string name = (cur.Name ?? "").Trim();
                            if (name.Length > 0 && name.Length <= 80)
                            {
                                bool canInvoke = false;
                                try
                                {
                                    canInvoke = (bool)el.GetCachedPropertyValue(AutomationElement.IsInvokePatternAvailableProperty) ||
                                                (bool)el.GetCachedPropertyValue(AutomationElement.IsTogglePatternAvailableProperty);
                                }
                                catch { }

                                int num = controls.Count + 1;
                                string targetId = "el_" + num;
                                CachedActionTargets[targetId] = el;
                                controls.Add(new Dictionary<string, object>
                                {
                                    { "number", num },
                                    { "targetId", targetId },
                                    { "role", role },
                                    { "name", name },
                                    { "canBackgroundInvoke", canInvoke },
                                    { "bounds", new Dictionary<string, object>
                                        {
                                            { "x", (int)Math.Round(r.X) },
                                            { "y", (int)Math.Round(r.Y) },
                                            { "width", (int)Math.Round(r.Width) },
                                            { "height", (int)Math.Round(r.Height) }
                                        }
                                    }
                                });
                            }
                        }

                        if (d < 8)
                        {
                            var child = walker.GetFirstChild(el, cacheReq);
                            int lim = 36;
                            var tmp = new List<AutomationElement>();
                            while (child != null && lim-- > 0)
                            {
                                tmp.Add(child);
                                try { child = walker.GetNextSibling(child, cacheReq); } catch { break; }
                            }
                            for (int i = tmp.Count - 1; i >= 0; i--)
                            {
                                stack.Push(tmp[i]);
                                depths.Push(d + 1);
                            }
                        }
                    }
                    catch { }
                }
            }

            return new Dictionary<string, object>
            {
                { "windowHwnd", fg.ToInt64().ToString() },
                { "controls", controls },
                { "durationMs", sw.ElapsedMilliseconds }
            };
        }

        static object HandleUiaInvoke(Dictionary<string, object> p)
        {
            string targetId = GetStr(p, "targetId", "");
            AutomationElement el;
            if (!CachedActionTargets.TryGetValue(targetId, out el) || el == null)
            {
                return new Dictionary<string, object> { { "invoked", false }, { "reason", "target_expired" } };
            }
            try
            {
                if (el.Current.IsPassword || !el.Current.IsEnabled)
                {
                    return new Dictionary<string, object> { { "invoked", false }, { "reason", "disabled_or_protected" } };
                }
                object pat;
                if (el.TryGetCurrentPattern(InvokePattern.Pattern, out pat))
                {
                    ((InvokePattern)pat).Invoke();
                    return new Dictionary<string, object> { { "invoked", true }, { "pattern", "Invoke" } };
                }
                if (el.TryGetCurrentPattern(TogglePattern.Pattern, out pat))
                {
                    ((TogglePattern)pat).Toggle();
                    return new Dictionary<string, object> { { "invoked", true }, { "pattern", "Toggle" } };
                }
                if (el.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pat))
                {
                    ((SelectionItemPattern)pat).Select();
                    return new Dictionary<string, object> { { "invoked", true }, { "pattern", "Select" } };
                }
            }
            catch (Exception ex)
            {
                return new Dictionary<string, object> { { "invoked", false }, { "reason", ex.Message } };
            }
            return new Dictionary<string, object> { { "invoked", false }, { "reason", "no_invoke_pattern" } };
        }

        static object HandleUiaClickByName(Dictionary<string, object> p)
        {
            string query = GetStr(p, "query", "").Trim();
            if (query.Length == 0) throw new ArgumentException("query is required");
            bool invokeOnly = GetBool(p, "invokeOnly", false);
            bool expand = GetBool(p, "expand", false);
            string roleFilter = GetStr(p, "role", "").Trim().ToLowerInvariant();

            IntPtr fg = Win32.GetForegroundWindow();
            if (fg == IntPtr.Zero) return new Dictionary<string, object> { { "found", false }, { "reason", "no_foreground_window" } };
            AutomationElement root = AutomationElement.FromHandle(fg);
            if (root == null) return new Dictionary<string, object> { { "found", false } };

            string qLow = query.ToLowerInvariant();
            AutomationElement bestEl = null;
            int bestScore = -1;
            System.Windows.Rect bestRect = System.Windows.Rect.Empty;
            string bestName = "";
            string bestRole = "";

            var walker = TreeWalker.ControlViewWalker;
            var stack = new Stack<AutomationElement>();
            var depths = new Stack<int>();
            stack.Push(root);
            depths.Push(0);
            int visited = 0;
            var sw = Stopwatch.StartNew();

            while (stack.Count > 0 && visited < 550 && sw.ElapsedMilliseconds < 1100)
            {
                var el = stack.Pop();
                int d = depths.Pop();
                visited++;
                try
                {
                    var cur = el.Current;
                    if (cur.IsPassword || cur.IsOffscreen || !cur.IsEnabled) continue;

                    string ctype = cur.ControlType != null ? cur.ControlType.ProgrammaticName.Replace("ControlType.", "").ToLowerInvariant() : "";
                    string name = (cur.Name ?? "").Trim();
                    string aid = (cur.AutomationId ?? "").Trim();
                    System.Windows.Rect r = cur.BoundingRectangle;

                    if (name.Length > 0 && !double.IsInfinity(r.X) && r.Width >= 6 && r.Height >= 6)
                    {
                        bool roleOk = roleFilter.Length == 0 || ctype.Contains(roleFilter);
                        if (roleOk)
                        {
                            string nLow = name.ToLowerInvariant();
                            string aLow = aid.ToLowerInvariant();
                            int score = -1;
                            if (nLow == qLow || aLow == qLow) score = 100;
                            else if (nLow.StartsWith(qLow)) score = 75;
                            else if (nLow.Contains(qLow) || aLow.Contains(qLow)) score = 50;

                            // Prefer clickable button/menu/tab/link roles over generic containers
                            if (score > 0 && (ctype == "button" || ctype == "menuitem" || ctype == "tabitem" || ctype == "hyperlink" || ctype == "checkbox" || ctype == "splitbutton"))
                            {
                                score += 15;
                            }

                            if (score > bestScore)
                            {
                                bestScore = score;
                                bestEl = el;
                                bestRect = r;
                                bestName = name;
                                bestRole = ctype;
                                if (score >= 115) break;
                            }
                        }
                    }

                    if (d < 9)
                    {
                        var ch = walker.GetFirstChild(el);
                        int lim = 38;
                        while (ch != null && lim-- > 0)
                        {
                            stack.Push(ch);
                            depths.Push(d + 1);
                            try { ch = walker.GetNextSibling(ch); } catch { break; }
                        }
                    }
                }
                catch { }
            }

            if (bestEl == null)
            {
                return new Dictionary<string, object> { { "found", false } };
            }

            bool invoked = false;
            string pattern = "";
            if (expand)
            {
                object ep;
                if (bestEl.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out ep))
                {
                    try
                    {
                        ((ExpandCollapsePattern)ep).Expand();
                        invoked = true;
                        pattern = "Expand";
                    }
                    catch { }
                }
            }
            if (!invoked && invokeOnly)
            {
                object pat;
                if (bestEl.TryGetCurrentPattern(InvokePattern.Pattern, out pat))
                {
                    try { ((InvokePattern)pat).Invoke(); invoked = true; pattern = "Invoke"; } catch { }
                }
                else if (bestEl.TryGetCurrentPattern(TogglePattern.Pattern, out pat))
                {
                    try { ((TogglePattern)pat).Toggle(); invoked = true; pattern = "Toggle"; } catch { }
                }
                else if (bestEl.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pat))
                {
                    try { ((SelectionItemPattern)pat).Select(); invoked = true; pattern = "Select"; } catch { }
                }
            }

            return new Dictionary<string, object>
            {
                { "found", true },
                { "invoked", invoked },
                { "pattern", pattern },
                { "name", bestName },
                { "role", bestRole },
                { "bounds", new Dictionary<string, object>
                    {
                        { "x", (int)Math.Round(bestRect.X) },
                        { "y", (int)Math.Round(bestRect.Y) },
                        { "width", (int)Math.Round(bestRect.Width) },
                        { "height", (int)Math.Round(bestRect.Height) }
                    }
                }
            };
        }

        static object HandleUiaFindField(Dictionary<string, object> p)
        {
            string query = GetStr(p, "query", "").Trim().ToLowerInvariant();
            IntPtr fg = Win32.GetForegroundWindow();
            if (fg == IntPtr.Zero) return new Dictionary<string, object> { { "found", false } };
            AutomationElement root = AutomationElement.FromHandle(fg);
            if (root == null) return new Dictionary<string, object> { { "found", false } };

            var walker = TreeWalker.ControlViewWalker;
            var stack = new Stack<AutomationElement>();
            var depths = new Stack<int>();
            stack.Push(root);
            depths.Push(0);
            int visited = 0;

            AutomationElement best = null;
            int bestScore = -1;
            System.Windows.Rect bestRect = System.Windows.Rect.Empty;
            string bestName = "";

            while (stack.Count > 0 && visited < 480)
            {
                var el = stack.Pop();
                int d = depths.Pop();
                visited++;
                try
                {
                    var cur = el.Current;
                    if (cur.IsPassword || cur.IsOffscreen || !cur.IsEnabled) continue;
                    var ct = cur.ControlType;
                    bool isField = ct == ControlType.Edit || ct == ControlType.ComboBox || ct == ControlType.Document;
                    System.Windows.Rect r = cur.BoundingRectangle;
                    if (isField && !double.IsInfinity(r.X) && r.Width >= 20 && r.Height >= 12)
                    {
                        string name = (cur.Name ?? "").Trim();
                        string aid = (cur.AutomationId ?? "").Trim();
                        string nLow = name.ToLowerInvariant();
                        string aLow = aid.ToLowerInvariant();
                        int score = 10;
                        if (query.Length > 0)
                        {
                            if (nLow == query || aLow == query) score = 100;
                            else if (nLow.Contains(query) || aLow.Contains(query)) score = 70;
                            else score = 1;
                        }
                        else if (cur.HasKeyboardFocus)
                        {
                            score = 90;
                        }
                        if (score > bestScore)
                        {
                            bestScore = score;
                            best = el;
                            bestRect = r;
                            bestName = name;
                        }
                    }
                    if (d < 9)
                    {
                        var ch = walker.GetFirstChild(el);
                        int lim = 36;
                        while (ch != null && lim-- > 0)
                        {
                            stack.Push(ch);
                            depths.Push(d + 1);
                            try { ch = walker.GetNextSibling(ch); } catch { break; }
                        }
                    }
                }
                catch { }
            }

            if (best == null || (query.Length > 0 && bestScore <= 1))
            {
                return new Dictionary<string, object> { { "found", false } };
            }
            return new Dictionary<string, object>
            {
                { "found", true },
                { "name", bestName },
                { "bounds", new Dictionary<string, object>
                    {
                        { "x", (int)Math.Round(bestRect.X) },
                        { "y", (int)Math.Round(bestRect.Y) },
                        { "width", (int)Math.Round(bestRect.Width) },
                        { "height", (int)Math.Round(bestRect.Height) }
                    }
                }
            };
        }

        static object HandleDetectDialogs()
        {
            var dialogs = new List<Dictionary<string, object>>();
            Win32.EnumWindows(delegate(IntPtr hwnd, IntPtr lp)
            {
                if (!Win32.IsWindowVisible(hwnd)) return true;
                var sbCls = new StringBuilder(128);
                Win32.GetClassName(hwnd, sbCls, sbCls.Capacity);
                string cls = sbCls.ToString();
                var sbTit = new StringBuilder(256);
                Win32.GetWindowText(hwnd, sbTit, sbTit.Capacity);
                string title = sbTit.ToString();
                if (cls == "#32770" || cls.Contains("Dialog") || title.IndexOf("Error", StringComparison.OrdinalIgnoreCase) >= 0 ||
                    title.IndexOf("Confirm", StringComparison.OrdinalIgnoreCase) >= 0 || title.IndexOf("Save", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    if (!title.StartsWith("Screen Dive", StringComparison.OrdinalIgnoreCase))
                    {
                        var r = GetTrueWindowRect(hwnd);
                        dialogs.Add(new Dictionary<string, object>
                        {
                            { "hwnd", hwnd.ToInt64().ToString() },
                            { "title", title },
                            { "className", cls },
                            { "bounds", new Dictionary<string, object> { { "x", r.Left }, { "y", r.Top }, { "width", r.Right - r.Left }, { "height", r.Bottom - r.Top } } }
                        });
                    }
                }
                return true;
            }, IntPtr.Zero);
            return dialogs;
        }

        // ---------- Offline Windows Speech Recognition (STT) & Speech Synthesis (TTS) ----------
        static object HandleSpeechStatus()
        {
#if HAS_SPEECH
            try
            {
                var recs = SpeechRecognitionEngine.InstalledRecognizers();
                var names = new List<string>();
                foreach (var r in recs) names.Add(r.Culture.Name + " (" + r.Name + ")");
                return new Dictionary<string, object>
                {
                    { "available", recs.Count > 0 },
                    { "recognizers", names },
                    { "listening", SpeechRec != null }
                };
            }
            catch (Exception ex)
            {
                return new Dictionary<string, object> { { "available", false }, { "error", ex.Message }, { "listening", false } };
            }
#else
            return new Dictionary<string, object> { { "available", false }, { "listening", false } };
#endif
        }

        static object HandleSpeechStart(Dictionary<string, object> p)
        {
#if HAS_SPEECH
            lock (SpeechLock)
            {
                if (SpeechRec != null) return new Dictionary<string, object> { { "listening", true } };
                var recs = SpeechRecognitionEngine.InstalledRecognizers();
                if (recs.Count == 0) throw new InvalidOperationException("No Windows offline Speech Recognizer installed.");
                var rec = new SpeechRecognitionEngine(recs[0]);
                rec.SetInputToDefaultAudioDevice();

                // High-precision local command grammar + free dictation grammar
                var cmds = new Choices(new string[] {
                    "scroll down", "scroll up", "scroll down a bit", "scroll up a bit", "a little more",
                    "page down", "page up", "next tab", "previous tab", "new tab", "close tab",
                    "zoom in", "zoom out", "reset zoom", "go back", "go forward", "reload",
                    "show numbers", "hide numbers", "clear", "stop", "screenshot",
                    "open notepad", "open chrome", "open edge", "open downloads", "open explorer",
                    "arrange side by side", "arrange grid", "explain this screen"
                });
                var gbCmd = new GrammarBuilder(cmds);
                gbCmd.Culture = recs[0].Culture;
                var cmdGrammar = new Grammar(gbCmd);
                cmdGrammar.Priority = 10;
                rec.LoadGrammar(cmdGrammar);

                // Number selection grammar: "click 1" .. "click 30"
                var numList = new List<string>();
                for (int i = 1; i <= 30; i++)
                {
                    numList.Add("click " + i);
                    numList.Add("click number " + i);
                }
                var gbNum = new GrammarBuilder(new Choices(numList.ToArray()));
                gbNum.Culture = recs[0].Culture;
                var numGrammar = new Grammar(gbNum);
                numGrammar.Priority = 12;
                rec.LoadGrammar(numGrammar);

                try
                {
                    var dict = new DictationGrammar();
                    dict.Name = "dictation";
                    rec.LoadGrammar(dict);
                }
                catch { }

                try
                {
                    rec.InitialSilenceTimeout = TimeSpan.Zero;
                    rec.BabbleTimeout = TimeSpan.FromSeconds(5);
                    rec.EndSilenceTimeout = TimeSpan.FromMilliseconds(550);
                    rec.EndSilenceTimeoutAmbiguous = TimeSpan.FromMilliseconds(750);
                }
                catch { }

                rec.SpeechHypothesized += delegate(object s, SpeechHypothesizedEventArgs ev)
                {
                    if (ev.Result != null && !string.IsNullOrWhiteSpace(ev.Result.Text))
                    {
                        WriteJson(new Dictionary<string, object>
                        {
                            { "event", "speech_hypothesized" },
                            { "text", ev.Result.Text }
                        });
                    }
                };
                rec.SpeechRecognized += delegate(object s, SpeechRecognizedEventArgs ev)
                {
                    if (ev.Result != null && !string.IsNullOrWhiteSpace(ev.Result.Text) && ev.Result.Confidence >= 0.25f)
                    {
                        WriteJson(new Dictionary<string, object>
                        {
                            { "event", "speech_recognized" },
                            { "text", ev.Result.Text },
                            { "confidence", Math.Round(ev.Result.Confidence, 3) }
                        });
                    }
                };
                rec.RecognizeCompleted += delegate(object s, RecognizeCompletedEventArgs ev)
                {
                    if (ev.Cancelled) return;
                    lock (SpeechLock)
                    {
                        if (SpeechRec == rec)
                        {
                            try { rec.RecognizeAsync(RecognizeMode.Multiple); } catch { }
                        }
                    }
                };
                rec.RecognizeAsync(RecognizeMode.Multiple);
                SpeechRec = rec;
                return new Dictionary<string, object> { { "listening", true }, { "culture", recs[0].Culture.Name } };
            }
#else
            throw new NotSupportedException("Built without System.Speech support.");
#endif
        }

        static object HandleSpeechStop()
        {
#if HAS_SPEECH
            lock (SpeechLock)
            {
                if (SpeechRec != null)
                {
                    try { SpeechRec.RecognizeAsyncCancel(); } catch { }
                    try { SpeechRec.Dispose(); } catch { }
                    SpeechRec = null;
                }
            }
#endif
            return new Dictionary<string, object> { { "listening", false } };
        }

        static object HandleSpeakText(Dictionary<string, object> p)
        {
#if HAS_SPEECH
            string text = GetStr(p, "text", "").Trim();
            if (text.Length == 0) return new Dictionary<string, object> { { "spoken", false } };
            lock (SpeechLock)
            {
                if (SpeechSyn == null)
                {
                    SpeechSyn = new SpeechSynthesizer();
                    SpeechSyn.SetOutputToDefaultAudioDevice();
                    SpeechSyn.Rate = 1;
                }
                SpeechSyn.SpeakAsyncCancelAll();
                SpeechSyn.SpeakAsync(text);
            }
            return new Dictionary<string, object> { { "spoken", true } };
#else
            return new Dictionary<string, object> { { "spoken", false } };
#endif
        }

        static object HandleSpeakStop()
        {
#if HAS_SPEECH
            lock (SpeechLock)
            {
                if (SpeechSyn != null) SpeechSyn.SpeakAsyncCancelAll();
            }
#endif
            return new Dictionary<string, object> { { "stopped", true } };
        }

        // ---------- Windows CoreAudio Default Capture Mic Status & Unmute ----------
        [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IAudioEndpointVolume
        {
            int RegisterControlChangeNotify(IntPtr pNotify);
            int UnregisterControlChangeNotify(IntPtr pNotify);
            int GetChannelCount(out uint pnChannelCount);
            int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
            int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
            int GetMasterVolumeLevel(out float pfLevelDB);
            int GetMasterVolumeLevelScalar(out float pfLevel);
            int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
            int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
            int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
            int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
            int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
            int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
        }

        [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IMMDevice
        {
            int Activate(ref Guid id, uint clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object interfacePointer);
        }

        [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IMMDeviceEnumerator
        {
            int EnumAudioEndpoints(int dataFlow, uint dwStateMask, out IntPtr ppDevices);
            int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
        }

        [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
        class MMDeviceEnumeratorComObject { }

        static IAudioEndpointVolume GetDefaultMicVolume()
        {
            var en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
            IMMDevice dev;
            en.GetDefaultAudioEndpoint(1, 0, out dev); // eCapture=1, eConsole=0
            Guid iid = typeof(IAudioEndpointVolume).GUID;
            object obj;
            dev.Activate(ref iid, 23, IntPtr.Zero, out obj);
            return (IAudioEndpointVolume)obj;
        }

        static object HandleMicStatus()
        {
            try
            {
                var vol = GetDefaultMicVolume();
                float lvl;
                vol.GetMasterVolumeLevelScalar(out lvl);
                bool mute;
                vol.GetMute(out mute);
                return new Dictionary<string, object>
                {
                    { "ok", true },
                    { "volumePercent", Math.Round(lvl * 100.0, 1) },
                    { "muted", mute }
                };
            }
            catch (Exception ex)
            {
                return new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } };
            }
        }

        static object HandleMicUnmute()
        {
            try
            {
                var vol = GetDefaultMicVolume();
                vol.SetMute(false, Guid.Empty);
                float lvl;
                vol.GetMasterVolumeLevelScalar(out lvl);
                if (lvl < 0.5f)
                {
                    vol.SetMasterVolumeLevelScalar(0.85f, Guid.Empty);
                    lvl = 0.85f;
                }
                bool mute;
                vol.GetMute(out mute);
                return new Dictionary<string, object>
                {
                    { "ok", true },
                    { "volumePercent", Math.Round(lvl * 100.0, 1) },
                    { "muted", mute }
                };
            }
            catch (Exception ex)
            {
                return new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } };
            }
        }
    }
}
