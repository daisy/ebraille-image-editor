const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');
const AdmZip = require('adm-zip');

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

ipcMain.handle('create-temp-dir', async () => {
    return fs.promises.mkdtemp(path.join(os.tmpdir(), 'ebraille-'));
});

ipcMain.handle('create-zip', async (_event, srcDir, destZip, opfRelative) => {
    const zip = new AdmZip();
    zip.addFile('mimetype', Buffer.from('application/epub+zip'));
    const containerPath = path.join(srcDir, 'META-INF', 'container.xml');
    let hasContainer = false;
    try {
        await fs.promises.access(containerPath);
        hasContainer = true;
    } catch {}
    if (!hasContainer) {
        const containerXml =
            '<?xml version="1.0" encoding="UTF-8"?>\n' +
            '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n' +
            '  <rootfiles>\n' +
            '    <rootfile full-path="' + opfRelative + '" media-type="application/oebps-package+xml"/>\n' +
            '  </rootfiles>\n' +
            '</container>';
        zip.addFile('META-INF/container.xml', Buffer.from(containerXml, 'utf8'));
    }
    const walk = async (dir, zipBase) => {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path.join(dir, entry.name);
            const zipPath = zipBase ? zipBase + '/' + entry.name : entry.name;
            if (entry.isDirectory()) {
                await walk(fullPath, zipPath);
            } else {
                if (zipPath === 'mimetype') continue;
                if (!hasContainer && zipPath === 'META-INF/container.xml') continue;
                const content = await fs.promises.readFile(fullPath);
                zip.addFile(zipPath, content);
            }
        }
    };
    await walk(srcDir, '');
    zip.writeZip(destZip);
});

ipcMain.handle('extract-zip', async (_event, zipPath) => {
    const destDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ebraille-'));
    const zip = new AdmZip(zipPath);
    zip.extractAllTo(destDir, true);
    const indexPath = path.join(destDir, 'index.html');
    try {
        await fs.promises.access(indexPath);
        return indexPath;
    } catch {}
    const files = await fs.promises.readdir(destDir);
    const htmlFile = files.find(f => f.endsWith('.html'));
    if (htmlFile)
        return path.join(destDir, htmlFile);
    throw new Error('No HTML entry file found in ZIP');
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
    if (excludeSet) {
        const removeEmpty = async (dir) => {
            const entries = await fs.promises.readdir(dir, { withFileTypes: true });
            for (const entry of entries)
                if (entry.isDirectory())
                    await removeEmpty(path.join(dir, entry.name));
            if ((await fs.promises.readdir(dir)).length === 0)
                await fs.promises.rmdir(dir);
        };
        const entries = await fs.promises.readdir(dest, { withFileTypes: true });
        for (const entry of entries)
            if (entry.isDirectory())
                await removeEmpty(path.join(dest, entry.name));
    }
});
