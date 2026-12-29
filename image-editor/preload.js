const { contextBridge, ipcRenderer } = require('electron');
const path = require('path');

contextBridge.exposeInMainWorld('electronAPI', {
    editorURL: require('url').pathToFileURL(__dirname).href,
    readFile: (filePath) => ipcRenderer.invoke('read-file', filePath),
    writeFile: (filePath, content) => ipcRenderer.invoke('write-file', filePath, content),
    pathJoin: (...parts) => path.join(...parts),
    showOpenDialog: (options) => ipcRenderer.invoke('show-open-dialog', options),
    showSaveDialog: (options) => ipcRenderer.invoke('show-save-dialog', options),
    showMessageBox: (options) => ipcRenderer.invoke('show-message-box', options),
    copyFile: (src, dest) => ipcRenderer.invoke('copy-file', src, dest),
    copyDir: (src, dest, exclude) => ipcRenderer.invoke('copy-dir', src, dest, exclude),
    removeDir: (dirPath) => ipcRenderer.invoke('remove-dir', dirPath),
    pathExists: (filePath) => ipcRenderer.invoke('path-exists', filePath),
    createTempDir: () => ipcRenderer.invoke('create-temp-dir'),
    createZip: (srcDir, destZip, opfRelative) => ipcRenderer.invoke('create-zip', srcDir, destZip, opfRelative),
    extractZip: (zipPath) => ipcRenderer.invoke('extract-zip', zipPath)
});
