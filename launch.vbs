Option Explicit

Dim fso, shell, rootDir, nodeExe, launchScript, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

rootDir = fso.GetParentFolderName(WScript.ScriptFullName)
launchScript = fso.BuildPath(rootDir, "scripts\launch.mjs")

nodeExe = "C:\Program Files\nodejs\node.exe"
If Not fso.FileExists(nodeExe) Then
  nodeExe = "node.exe"
End If

cmd = """" & nodeExe & """ """ & launchScript & """"
shell.CurrentDirectory = rootDir
shell.Run cmd, 0, False
