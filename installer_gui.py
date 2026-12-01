from __future__ import annotations

import base64
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import winreg
from pathlib import Path

APP_NAME = "TAKT Universal Media Console"
APP_SHORT = "TAKT"
APP_VERSION = "1.0.0"
PUBLISHER = "Tanmay Tiwari (Silent Programmer)"


def resource_path(rel: str) -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS) / rel
    return Path(__file__).resolve().parent / rel


def _get_desktop_dir() -> Path:
    try:
        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders",
        ) as key:
            raw, _ = winreg.QueryValueEx(key, "Desktop")
            expanded = Path(os.path.expandvars(str(raw)))
            if expanded.exists():
                return expanded
    except Exception:
        pass
    fallback = Path.home() / "OneDrive" / "Desktop"
    if fallback.exists():
        return fallback
    return Path.home() / "Desktop"


def _create_shortcut(lnk_path: Path, target: Path, icon: Path, workdir: Path) -> None:
    lnk_path.parent.mkdir(parents=True, exist_ok=True)
    ps = (
        "$s = (New-Object -ComObject WScript.Shell).CreateShortcut('{lnk}');"
        "$s.TargetPath = '{tgt}';"
        "$s.WorkingDirectory = '{wd}';"
        "$s.IconLocation = '{ico}';"
        "$s.Description = '{desc}';"
        "$s.Save()"
    ).format(
        lnk=str(lnk_path).replace("'", "''"),
        tgt=str(target).replace("'", "''"),
        wd=str(workdir).replace("'", "''"),
        ico=str(icon).replace("'", "''"),
        desc=APP_NAME,
    )
    subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps],
        check=True,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


def _register_uninstall(
    install_dir: Path, icon_path: Path, uninstall_cmd: Path
) -> None:
    key_path = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\TAKT"
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, key_path) as key:
        winreg.SetValueEx(key, "DisplayName", 0, winreg.REG_SZ, APP_NAME)
        winreg.SetValueEx(key, "DisplayVersion", 0, winreg.REG_SZ, APP_VERSION)
        winreg.SetValueEx(key, "Publisher", 0, winreg.REG_SZ, PUBLISHER)
        winreg.SetValueEx(key, "DisplayIcon", 0, winreg.REG_SZ, str(icon_path))
        winreg.SetValueEx(key, "InstallLocation", 0, winreg.REG_SZ, str(install_dir))
        winreg.SetValueEx(key, "UninstallString", 0, winreg.REG_SZ, f'"{uninstall_cmd}"')
        winreg.SetValueEx(key, "NoModify", 0, winreg.REG_DWORD, 1)
        winreg.SetValueEx(key, "NoRepair", 0, winreg.REG_DWORD, 1)


def _load_icon_data_uri() -> str:
    for rel in ("assets/icon.png", "assets/app.ico"):
        p = resource_path(rel)
        if p.exists():
            raw = base64.b64encode(p.read_bytes()).decode("ascii")
            mime = "image/png" if rel.endswith(".png") else "image/x-icon"
            return f"data:{mime};base64,{raw}"
    return ""


class SetupApi:
    def __init__(self) -> None:
        self._window = None
        self._installed_exe: str | None = None

    def attach_window(self, window) -> None:
        self._window = window

    def get_defaults(self) -> dict:
        default_dir = str(Path(os.environ.get("LOCALAPPDATA", Path.home())) / "TAKT")
        free_gb = 0.0
        try:
            usage = shutil.disk_usage(Path(default_dir).anchor or "C:\\")
            free_gb = round(usage.free / (1024**3), 1)
        except Exception:
            pass
        return {
            "version": APP_VERSION,
            "install_dir": default_dir,
            "free_gb": free_gb,
            "required_mb": 148,
        }

    def browse_folder(self, current_dir: str) -> str:
        import webview

        if not self._window:
            return current_dir
        start = current_dir if os.path.isdir(current_dir) else str(Path.home())
        result = self._window.create_file_dialog(
            webview.FOLDER_DIALOG, directory=start
        )
        if result and len(result) > 0:
            return str(result[0])
        return current_dir

    def minimize(self) -> None:
        if self._window:
            self._window.minimize()

    def close(self) -> None:
        if self._window:
            self._window.destroy()

    def launch_and_close(self) -> None:
        if self._installed_exe and os.path.exists(self._installed_exe):
            subprocess.Popen(
                [self._installed_exe],
                cwd=str(Path(self._installed_exe).parent),
            )
        if self._window:
            self._window.destroy()

    def start_install(self, options: dict) -> None:
        threading.Thread(
            target=self._run_install, args=(options,), daemon=True
        ).start()

    def _emit(
        self,
        pct: int,
        step: str,
        detail: str,
        done: bool = False,
        error: str | None = None,
    ) -> None:
        if not self._window:
            return
        payload = json.dumps(
            {"pct": pct, "step": step, "detail": detail, "done": done, "error": error}
        )
        try:
            self._window.evaluate_js(f"window.__onSetupProgress({payload})")
        except Exception:
            pass

    def _run_install(self, options: dict) -> None:
        try:
            dest = Path(str(options.get("install_dir", "")).strip())
            desktop = bool(options.get("desktop", True))
            startmenu = bool(options.get("startmenu", True))
            register_apps = bool(options.get("register_apps", True))

            self._emit(8, "Preparing installation directory", str(dest))
            dest.mkdir(parents=True, exist_ok=True)
            time.sleep(0.15)

            src_exe = resource_path("payload/TAKT.exe")
            src_ico = resource_path("assets/app.ico")
            if not src_exe.exists():
                raise FileNotFoundError(f"Missing payload: {src_exe}")

            dst_exe = dest / "TAKT.exe"
            dst_ico = dest / "app.ico"

            total_bytes = src_exe.stat().st_size
            copied = 0
            with open(src_exe, "rb") as src_f, open(dst_exe, "wb") as dst_f:
                while True:
                    buf = src_f.read(4 * 1024 * 1024)
                    if not buf:
                        break
                    dst_f.write(buf)
                    copied += len(buf)
                    pct = 15 + int((copied / max(1, total_bytes)) * 55)
                    self._emit(
                        pct,
                        "Extracting application files",
                        f"TAKT.exe · {copied // (1024 * 1024)} / {total_bytes // (1024 * 1024)} MB",
                    )

            if src_ico.exists():
                shutil.copy2(src_ico, dst_ico)

            self._emit(76, "Writing uninstaller", "Uninstall.bat")
            uninstall_bat = dest / "Uninstall.bat"
            desktop_lnk = _get_desktop_dir() / "TAKT.lnk"
            start_dir = (
                Path(os.environ.get("APPDATA", ""))
                / "Microsoft"
                / "Windows"
                / "Start Menu"
                / "Programs"
                / "TAKT"
            )
            start_lnk = start_dir / "TAKT.lnk"

            uninstall_bat.write_text(
                f'@echo off\n'
                f'taskkill /F /IM TAKT.exe >nul 2>&1\n'
                f'del /Q "{desktop_lnk}" >nul 2>&1\n'
                f'rmdir /S /Q "{start_dir}" >nul 2>&1\n'
                f'reg delete "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\TAKT" /f >nul 2>&1\n'
                f'cd /d "%TEMP%"\n'
                f'rmdir /S /Q "{dest}"\n',
                encoding="utf-8",
            )
            time.sleep(0.1)

            self._emit(86, "Creating shortcuts", "Desktop & Start Menu")
            if desktop:
                _create_shortcut(desktop_lnk, dst_exe, dst_ico, dest)
            if startmenu:
                start_dir.mkdir(parents=True, exist_ok=True)
                _create_shortcut(start_lnk, dst_exe, dst_ico, dest)

            if register_apps:
                self._emit(94, "Registering application", "Windows Installed Apps")
                _register_uninstall(dest, dst_ico, uninstall_bat)

            self._installed_exe = str(dst_exe)
            time.sleep(0.12)
            self._emit(100, "Installation complete", str(dest), done=True)
        except Exception as exc:
            self._emit(0, "Installation failed", str(exc), done=False, error=str(exc))


def build_html(icon_uri: str) -> str:
    icon_tag = (
        f'<img src="{icon_uri}" alt="TAKT" class="brand-icon" />'
        if icon_uri
        else '<div class="brand-fallback">T</div>'
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>TAKT Setup</title>
<style>
  :root {{
    --bg: #0D0D0F;
    --sidebar: #111114;
    --surface: #16161A;
    --surface-hover: #1E1E24;
    --border: #242429;
    --border-strong: #323239;
    --ink: #F4F4F5;
    --muted: #A1A1AA;
    --dim: #71717A;
    --accent: #FF4D00;
    --green: #22C55E;
    --red: #EF4444;
    --btn-ink: #0D0D0F;
    --btn-bg: #F4F4F5;
    --btn-hover: #FFFFFF;
    --track: #232329;
  }}
  [data-theme="light"] {{
    --bg: #F7F7F9;
    --sidebar: #EFEFF2;
    --surface: #FFFFFF;
    --surface-hover: #E9E9EE;
    --border: #E2E2E7;
    --border-strong: #D0D0D7;
    --ink: #111113;
    --muted: #52525B;
    --dim: #71717A;
    --accent: #EA4600;
    --green: #16A34A;
    --red: #DC2626;
    --btn-ink: #FFFFFF;
    --btn-bg: #111113;
    --btn-hover: #27272A;
    --track: #E4E4E7;
  }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; user-select: none; }}
  html, body {{
    width: 100%; height: 100%; overflow: hidden;
    background: var(--bg); color: var(--ink);
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif;
    -webkit-font-smoothing: antialiased;
  }}
  .shell {{
    position: relative; width: 100%; height: 100%;
    display: grid; grid-template-columns: 236px 1fr;
    border: 1px solid var(--border-strong);
    background: var(--bg);
  }}

  /* Drag bar & minimal window controls */
  .titlebar {{
    position: absolute; top: 0; left: 0; right: 0; height: 40px;
    display: flex; align-items: center; justify-content: flex-end;
    padding: 0 12px; z-index: 20;
    -webkit-app-region: drag;
  }}
  .win-btns {{ display: flex; gap: 6px; -webkit-app-region: no-drag; }}
  .win-btn {{
    width: 26px; height: 26px; border-radius: 6px;
    border: 1px solid transparent; background: transparent;
    color: var(--dim); font-size: 13px; cursor: pointer;
    display: flex; align-items: center; justify-content: center;
    transition: background 0.12s, color 0.12s;
  }}
  .win-btn:hover {{ background: var(--surface); color: var(--ink); }}
  .win-btn.close:hover {{ background: rgba(239,68,68,0.16); color: #FCA5A5; }}

  /* Left Sidebar with ASCII Gradient Canvas */
  .left {{
    position: relative; overflow: hidden;
    background: var(--sidebar);
    border-right: 1px solid var(--border);
    padding: 28px 22px 22px;
    display: flex; flex-direction: column; justify-content: space-between;
  }}
  canvas#ascii {{
    position: absolute; inset: 0; width: 100%; height: 100%;
    pointer-events: none; z-index: 0;
  }}
  .left-top, .dev-credit {{
    position: relative; z-index: 2;
  }}
  .brand-row {{ display: flex; align-items: center; gap: 11px; }}
  .brand-icon {{ width: 38px; height: 38px; border-radius: 8px; }}
  .brand-fallback {{
    width: 38px; height: 38px; border-radius: 8px; background: var(--surface);
    display: flex; align-items: center; justify-content: center; font-weight: 700;
  }}
  .brand-title {{ font-size: 15px; font-weight: 600; letter-spacing: -0.01em; }}
  .brand-ver {{ font-family: Consolas, monospace; font-size: 11px; color: var(--dim); margin-top: 1px; }}

  .stepper {{ margin-top: 32px; display: flex; flex-direction: column; gap: 4px; }}
  .step-item {{
    display: flex; align-items: center; gap: 10px;
    padding: 7px 10px; border-radius: 6px;
    font-size: 12px; color: var(--dim); transition: all 0.15s;
  }}
  .step-item.active {{ background: var(--surface); color: var(--ink); font-weight: 600; }}
  .step-item.done {{ color: var(--muted); }}
  .step-ind {{
    width: 6px; height: 6px; border-radius: 999px;
    background: var(--border-strong); flex-shrink: 0;
  }}
  .step-item.active .step-ind {{ background: var(--accent); }}
  .step-item.done .step-ind {{ background: var(--green); }}

  .dev-credit {{
    border-top: 1px solid var(--border);
    padding-top: 14px;
  }}
  .dev-label {{
    font-family: Consolas, monospace; font-size: 10px;
    text-transform: uppercase; letter-spacing: 0.08em; color: var(--dim);
  }}
  .dev-name {{ font-size: 12px; font-weight: 600; color: var(--ink); margin-top: 3px; }}
  .dev-alias {{ font-family: Consolas, monospace; font-size: 11px; color: var(--muted); margin-top: 1px; }}

  /* Right Main Stage */
  .right {{
    padding: 48px 34px 24px;
    display: flex; flex-direction: column; justify-content: space-between;
  }}
  .page {{ display: none; animation: fadeIn 0.16s ease-out; }}
  .page.active {{ display: block; }}
  @keyframes fadeIn {{
    from {{ opacity: 0; transform: translateY(4px); }}
    to {{ opacity: 1; transform: translateY(0); }}
  }}
  h1 {{ font-size: 20px; font-weight: 600; letter-spacing: -0.02em; color: var(--ink); }}
  .lead {{ font-size: 13px; color: var(--muted); line-height: 1.5; margin-top: 6px; }}

  /* Clean Package Spec Table */
  .spec-table {{
    margin-top: 22px; border: 1px solid var(--border);
    border-radius: 8px; background: var(--surface);
    overflow: hidden;
  }}
  .spec-row {{
    display: flex; align-items: center; justify-content: space-between;
    padding: 10px 14px; font-size: 12px;
    border-bottom: 1px solid var(--border);
  }}
  .spec-row:last-child {{ border-bottom: none; }}
  .spec-k {{ color: var(--muted); }}
  .spec-v {{ font-family: Consolas, monospace; font-size: 11.5px; color: var(--ink); }}

  /* Destination Input */
  .field-label {{
    display: block; margin-top: 22px;
    font-size: 11px; font-weight: 600; color: var(--muted);
  }}
  .path-box {{ margin-top: 8px; display: flex; gap: 8px; }}
  .path-input {{
    flex: 1; background: var(--surface); border: 1px solid var(--border);
    border-radius: 6px; padding: 8px 12px; color: var(--ink);
    font-family: Consolas, monospace; font-size: 12px; outline: none;
  }}
  .path-input:focus {{ border-color: var(--border-strong); }}
  .btn-sec {{
    border: 1px solid var(--border); background: var(--surface);
    color: var(--ink); border-radius: 6px; padding: 8px 14px;
    font-size: 12px; font-weight: 500; cursor: pointer; transition: background 0.12s;
  }}
  .btn-sec:hover {{ background: var(--surface-hover); }}

  .opts {{ margin-top: 18px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); }}
  .opt-row {{
    display: flex; align-items: center; justify-content: space-between;
    padding: 10px 14px; font-size: 12px; color: var(--ink);
    border-bottom: 1px solid var(--border); cursor: pointer;
  }}
  .opt-row:last-child {{ border-bottom: none; }}
  .opt-row input {{ accent-color: var(--accent); width: 14px; height: 14px; cursor: pointer; }}

  /* Installing Progress */
  .prog-box {{
    margin-top: 24px; border: 1px solid var(--border);
    border-radius: 8px; background: var(--surface); padding: 16px;
  }}
  .prog-head {{ display: flex; justify-content: space-between; align-items: center; }}
  .prog-step {{ font-size: 12.5px; font-weight: 600; }}
  .prog-pct {{ font-family: Consolas, monospace; font-size: 12px; color: var(--ink); }}
  .prog-track {{
    margin-top: 12px; height: 5px; border-radius: 999px;
    background: var(--track); overflow: hidden;
  }}
  .prog-fill {{
    height: 100%; width: 0%; background: var(--accent); transition: width 0.12s linear;
  }}
  .prog-detail {{
    margin-top: 10px; font-family: Consolas, monospace;
    font-size: 11px; color: var(--muted);
  }}

  /* Complete */
  .done-pill {{
    display: inline-flex; align-items: center; gap: 7px;
    font-family: Consolas, monospace; font-size: 11px; color: var(--green);
    margin-bottom: 10px;
  }}
  .done-dot {{ width: 7px; height: 7px; border-radius: 999px; background: var(--green); }}
  .err-box {{
    margin-top: 12px; border: 1px solid rgba(239,68,68,0.4); background: rgba(239,68,68,0.1);
    color: #EF4444; border-radius: 6px; padding: 10px 12px; font-size: 12px; display: none;
  }}

  /* Footer */
  .footer {{
    display: flex; align-items: center; justify-content: space-between;
    border-top: 1px solid var(--border); padding-top: 16px;
  }}
  .disk-note {{ font-family: Consolas, monospace; font-size: 11px; color: var(--dim); }}
  .btn-group {{ display: flex; gap: 8px; }}
  .btn-primary {{
    border: none; border-radius: 6px; background: var(--btn-bg); color: var(--btn-ink);
    padding: 8px 18px; font-size: 12px; font-weight: 600; cursor: pointer;
    transition: background 0.12s;
  }}
  .btn-primary:hover {{ background: var(--btn-hover); }}
  .btn-primary:disabled {{ opacity: 0.45; cursor: not-allowed; }}
  .theme-btn {{
    width: auto; padding: 0 10px; gap: 5px;
    font-family: Consolas, monospace; font-size: 10.5px;
  }}
</style>
</head>
<body>
<div class="shell" id="shellRoot">
  <div class="titlebar">
    <div class="win-btns">
      <button class="win-btn theme-btn" id="themeBtn" onclick="toggleTheme()" title="Switch Light / Dark Mode">☀ Light</button>
      <button class="win-btn" onclick="pywebview.api.minimize()" title="Minimize">—</button>
      <button class="win-btn close" onclick="pywebview.api.close()" title="Close">×</button>
    </div>
  </div>

  <!-- Left Rail -->
  <aside class="left">
    <canvas id="ascii"></canvas>
    <div class="left-top">
      <div class="brand-row">
        {icon_tag}
        <div>
          <div class="brand-title">TAKT</div>
          <div class="brand-ver">v{APP_VERSION} · x64</div>
        </div>
      </div>

      <div class="stepper">
        <div class="step-item active" id="st-1"><span class="step-ind"></span> Welcome</div>
        <div class="step-item" id="st-2"><span class="step-ind"></span> Location</div>
        <div class="step-item" id="st-3"><span class="step-ind"></span> Installing</div>
        <div class="step-item" id="st-4"><span class="step-ind"></span> Finish</div>
      </div>
    </div>

    <div class="dev-credit">
      <div class="dev-label">Developed By</div>
      <div class="dev-name">Tanmay Tiwari</div>
      <div class="dev-alias">aka Silent Programmer</div>
    </div>
  </aside>

  <!-- Right Stage -->
  <main class="right">
    <div>
      <!-- Page 1: Welcome -->
      <div class="page active" id="pg-1">
        <h1>Install TAKT Desktop</h1>
        <p class="lead">
          Setup will install TAKT Universal Media Console on your computer.
        </p>

        <div class="spec-table">
          <div class="spec-row">
            <span class="spec-k">Application</span>
            <span class="spec-v">TAKT Universal Media Console</span>
          </div>
          <div class="spec-row">
            <span class="spec-k">Version &amp; Architecture</span>
            <span class="spec-v">{APP_VERSION} · Windows x64</span>
          </div>
          <div class="spec-row">
            <span class="spec-k">Bundled Components</span>
            <span class="spec-v">yt-dlp · FFmpeg 8.0 · 16x Engine</span>
          </div>
          <div class="spec-row">
            <span class="spec-k">Developer</span>
            <span class="spec-v">Tanmay Tiwari (Silent Programmer)</span>
          </div>
        </div>
      </div>

      <!-- Page 2: Location -->
      <div class="page" id="pg-2">
        <h1>Installation Location</h1>
        <p class="lead">Choose the destination folder and Windows integration options.</p>

        <label class="field-label">Install Directory</label>
        <div class="path-box">
          <input class="path-input" id="installDir" type="text" />
          <button class="btn-sec" onclick="browseDir()">Browse…</button>
        </div>

        <div class="opts">
          <label class="opt-row">
            <span>Create Desktop shortcut</span>
            <input type="checkbox" id="optDesktop" checked />
          </label>
          <label class="opt-row">
            <span>Add Start Menu shortcut</span>
            <input type="checkbox" id="optStart" checked />
          </label>
          <label class="opt-row">
            <span>Register in Windows Installed Apps</span>
            <input type="checkbox" id="optReg" checked />
          </label>
        </div>
      </div>

      <!-- Page 3: Installing -->
      <div class="page" id="pg-3">
        <h1>Installing TAKT</h1>
        <p class="lead">Please wait while TAKT is being installed on your system.</p>

        <div class="prog-box">
          <div class="prog-head">
            <span class="prog-step" id="progStep">Preparing...</span>
            <span class="prog-pct" id="progPct">0%</span>
          </div>
          <div class="prog-track">
            <div class="prog-fill" id="progFill"></div>
          </div>
          <div class="prog-detail" id="progDetail">Initializing setup payload...</div>
        </div>

        <div class="err-box" id="errBox"></div>
      </div>

      <!-- Page 4: Finish -->
      <div class="page" id="pg-4">
        <div class="done-pill"><span class="done-dot"></span> COMPLETE</div>
        <h1>TAKT is installed</h1>
        <p class="lead" id="donePath">
          Installation finished successfully.
        </p>

        <div class="spec-table">
          <div class="spec-row">
            <span class="spec-k">Executable</span>
            <span class="spec-v">TAKT.exe</span>
          </div>
          <div class="spec-row">
            <span class="spec-k">Publisher</span>
            <span class="spec-v">Tanmay Tiwari (Silent Programmer)</span>
          </div>
        </div>
      </div>
    </div>

    <div class="footer">
      <div class="disk-note" id="diskNote">Space required: ~148 MB</div>
      <div class="btn-group">
        <button class="btn-sec" id="btnBack" onclick="goStep(1)" style="display:none;">Back</button>
        <button class="btn-primary" id="btnNext" onclick="nextAction()">Continue</button>
      </div>
    </div>
  </main>
</div>

<script>
  let curStep = 1;

  window.addEventListener("pywebviewready", async () => {{
    const d = await pywebview.api.get_defaults();
    document.getElementById("installDir").value = d.install_dir;
    document.getElementById("diskNote").textContent =
      `Required: ~${{d.required_mb}} MB  ·  Available: ${{d.free_gb}} GB`;
  }});

  async function browseDir() {{
    const cur = document.getElementById("installDir").value;
    const chosen = await pywebview.api.browse_folder(cur);
    if (chosen) document.getElementById("installDir").value = chosen;
  }}

  function goStep(n) {{
    curStep = n;
    for (let i = 1; i <= 4; i++) {{
      document.getElementById("pg-" + i).classList.toggle("active", i === n);
      const st = document.getElementById("st-" + i);
      st.classList.toggle("active", i === n);
      st.classList.toggle("done", i < n);
    }}
    const back = document.getElementById("btnBack");
    const next = document.getElementById("btnNext");
    if (n === 1) {{
      back.style.display = "none";
      next.style.display = "inline-block";
      next.disabled = false;
      next.textContent = "Continue";
    }} else if (n === 2) {{
      back.style.display = "inline-block";
      next.style.display = "inline-block";
      next.disabled = false;
      next.textContent = "Install";
    }} else if (n === 3) {{
      back.style.display = "none";
      next.disabled = true;
      next.textContent = "Installing…";
    }} else if (n === 4) {{
      back.style.display = "inline-block";
      back.textContent = "Close";
      back.onclick = () => pywebview.api.close();
      next.disabled = false;
      next.textContent = "Launch TAKT";
    }}
  }}

  function nextAction() {{
    if (curStep === 1) {{
      goStep(2);
    }} else if (curStep === 2) {{
      goStep(3);
      pywebview.api.start_install({{
        install_dir: document.getElementById("installDir").value,
        desktop: document.getElementById("optDesktop").checked,
        startmenu: document.getElementById("optStart").checked,
        register_apps: document.getElementById("optReg").checked,
      }});
    }} else if (curStep === 4) {{
      pywebview.api.launch_and_close();
    }}
  }}

  window.__onSetupProgress = (p) => {{
    if (p.error) {{
      const eb = document.getElementById("errBox");
      eb.style.display = "block";
      eb.textContent = p.error;
      document.getElementById("progStep").textContent = "Installation Failed";
      const next = document.getElementById("btnNext");
      next.disabled = false;
      next.textContent = "Close";
      next.onclick = () => pywebview.api.close();
      return;
    }}
    document.getElementById("progStep").textContent = p.step;
    document.getElementById("progPct").textContent = p.pct + "%";
    document.getElementById("progFill").style.width = p.pct + "%";
    document.getElementById("progDetail").textContent = p.detail;
    if (p.done) {{
      document.getElementById("donePath").textContent =
        "Installed to " + document.getElementById("installDir").value;
      setTimeout(() => goStep(4), 250);
    }}
  }};

  let isLight = false;
  function toggleTheme() {{
    isLight = !isLight;
    document.getElementById("shellRoot").setAttribute("data-theme", isLight ? "light" : "dark");
    document.getElementById("themeBtn").textContent = isLight ? "☾ Dark" : "☀ Light";
  }}

  // Subtle gradient ASCII art wave in left pane
  const asciiCanvas = document.getElementById("ascii");
  const asciiCtx = asciiCanvas.getContext("2d");
  const ramp = " .·:-=+*#%@";
  let lastAscii = 0;

  function drawAscii(now) {{
    requestAnimationFrame(drawAscii);
    if (now - lastAscii < 45) return;
    lastAscii = now;

    const w = asciiCanvas.width = asciiCanvas.offsetWidth;
    const h = asciiCanvas.height = asciiCanvas.offsetHeight;
    asciiCtx.clearRect(0, 0, w, h);
    asciiCtx.font = "11px Consolas, monospace";
    asciiCtx.textBaseline = "top";

    const t = now * 0.0011;
    for (let y = 0; y < h; y += 17) {{
      const ny = y / Math.max(1, h);
      for (let x = 0; x < w; x += 11) {{
        const nx = x / Math.max(1, w);
        const w1 = Math.sin(nx * 4.8 - t * 1.1 + ny * 2.4);
        const w2 = Math.cos(nx * 2.9 + t * 0.7 - ny * 3.6);
        const v = Math.max(0, Math.min(0.999, w1 * 0.3 + w2 * 0.25 + ny * 0.25 + 0.35));
        const ch = ramp[Math.floor(v * ramp.length)];
        if (ch === " ") continue;

        // Smooth gradient across character density & vertical position
        if (v > 0.72) {{
          asciiCtx.fillStyle = isLight ? "rgba(234, 70, 0, 0.26)" : "rgba(255, 77, 0, 0.30)";
        }} else if (v > 0.50) {{
          asciiCtx.fillStyle = isLight ? "rgba(113, 113, 122, 0.22)" : "rgba(161, 161, 170, 0.16)";
        }} else {{
          asciiCtx.fillStyle = isLight ? "rgba(161, 161, 170, 0.16)" : "rgba(82, 82, 91, 0.14)";
        }}
        asciiCtx.fillText(ch, x, y);
      }}
    }}
  }}
  requestAnimationFrame(drawAscii);
</script>
</body>
</html>"""


def main() -> None:
    import webview

    api = SetupApi()
    html = build_html(_load_icon_data_uri())
    window = webview.create_window(
        f"{APP_SHORT} Setup",
        html=html,
        js_api=api,
        width=720,
        height=460,
        resizable=False,
        frameless=True,
        easy_drag=True,
        background_color="#0D0D0F",
    )
    api.attach_window(window)
    webview.start()


if __name__ == "__main__":
    main()
