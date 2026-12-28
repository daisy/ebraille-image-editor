const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

let mainWindow;

async function createWindow() {
    const args = process.argv.slice(app.isPackaged ? 1 : 2);
    const filePath = args[0]
        ? path.resolve(args[0])
        : path.join(__dirname, 'landing.html');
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
    mainWindow.loadFile(filePath);

    let closing = false;
    mainWindow.on('close', (event) => {
        if (closing) return;
        event.preventDefault();
        mainWindow.webContents.executeJavaScript(
            'window.confirmClose ? window.confirmClose() : true'
        ).then(canClose => {
            if (canClose) {
                closing = true;
                mainWindow.close();
            }
        }).catch(() => {
            closing = true;
            mainWindow.close();
        });
    });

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
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
    await fs.promises.writeFile(filePath, content, 'utf8');
});

ipcMain.handle('show-open-dialog', async (_event, options) => {
    return dialog.showOpenDialog(mainWindow, options);
});

ipcMain.handle('show-save-dialog', async (_event, options) => {
    return dialog.showSaveDialog(mainWindow, options);
});

ipcMain.handle('copy-file', async (_event, src, dest) => {
    await fs.promises.mkdir(path.dirname(dest), { recursive: true });
    await fs.promises.copyFile(src, dest);
});

ipcMain.handle('show-message-box', async (_event, options) => {
    return dialog.showMessageBox(mainWindow, options);
});

ipcMain.handle('remove-dir', async (_event, dirPath) => {
    await fs.promises.rm(dirPath, { recursive: true, force: true });
});

ipcMain.handle('path-exists', async (_event, filePath) => {
    try {
        await fs.promises.access(filePath);
        return true;
    } catch {
        return false;
    }
});

ipcMain.handle('copy-dir', async (_event, src, dest, exclude) => {
    const excludeSet = exclude
        ? new Set(exclude.map(p => path.join(src, p)))
        : null;
    await fs.promises.cp(src, dest, {
        recursive: true,
        force: true,
        filter: excludeSet ? (filePath) => !excludeSet.has(filePath) : undefined
    });
});
