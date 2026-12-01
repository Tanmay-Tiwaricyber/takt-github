; Inno Setup Script for TAKT Windows Installer (TAKT-Setup.exe)
; Compile with Inno Setup (ISCC.exe) if installed

[Setup]
AppName=TAKT Universal Media Console
AppVersion=1.0.0
DefaultDirName={autopf}\TAKT
DefaultGroupName=TAKT
OutputDir=dist
OutputBaseFilename=TAKT-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Files]
Source: "dist\TAKT.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\TAKT"; Filename: "{app}\TAKT.exe"
Name: "{autodesktop}\TAKT"; Filename: "{app}\TAKT.exe"

[Run]
Filename: "{app}\TAKT.exe"; Description: "Launch TAKT"; Flags: nowait postinstall skipifsilent
