const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

let mainWindow;

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false
        }
    });
    const args = process.argv.slice(app.isPackaged ? 1 : 2);
    mainWindow.loadFile(args[0] ? path.resolve(args[0]) : 'sample/index.html');

    // Inject the editor's JS into the eBraille page
    const bundleURL = pathToFileURL(path.join(__dirname, 'bundle.js')).href;
    mainWindow.webContents.on('dom-ready', () => {
        mainWindow.webContents.executeJavaScript(`
            const script = document.createElement('script');
            script.src = ${JSON.stringify(bundleURL)};
            document.head.appendChild(script);
        `);
    });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => app.quit());

ipcMain.handle('read-file', async (_event, filePath) => {
    return fs.promises.readFile(filePath, 'utf8');
});

ipcMain.handle('write-file', async (_event, filePath, content) => {
    await fs.promises.writeFile(filePath, content, 'utf8');
});
