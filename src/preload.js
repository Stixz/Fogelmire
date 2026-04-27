const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getDrives: () => ipcRenderer.invoke('fs:getDrives'),
  listDirectory: (path) => ipcRenderer.invoke('fs:listDirectory', path),
  getFolderChildren: (path) => ipcRenderer.invoke('fs:getFolderChildren', path),
  getFilePreview: (path) => ipcRenderer.invoke('fs:getFilePreview', path),
  getFileContent: (path) => ipcRenderer.invoke('fs:getFileContent', path),
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  maximizeWindow: () => ipcRenderer.send('window:maximize'),
  closeWindow: () => ipcRenderer.send('window:close')
});
