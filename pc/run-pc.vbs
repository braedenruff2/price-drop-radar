' Launches Price Drop Radar PC Link silently in the background (detached from any console window)
Set fso = CreateObject("Scripting.FileSystemObject")
pcDir = fso.GetParentFolderName(WScript.ScriptFullName)
scriptPath = pcDir & "\pdr_pc.mjs"
CreateObject("WScript.Shell").Run "node """ & scriptPath & """ serve", 0, False
