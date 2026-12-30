CreateObject("WScript.Shell").Run "cmd.exe /c """ & CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName) & "\publish.bat""", 0, False
