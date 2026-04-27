const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Nullify on close to prevent stale references
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools();
  }
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// Junction points to filter on Windows
const JUNCTION_POINTS = [
  'My Documents', 'My Music', 'My Pictures', 'My Video',
  'Local Settings', 'Application Data', 'PrintHood', 'NetHood',
  'Templates', 'SendTo', 'Start Menu', 'Programs', 'Startup',
  'Favorites', 'Recent', 'Cookies'
].map(s => s.toLowerCase());

// IPC handlers for file system operations

ipcMain.handle('fs:getDrives', async () => {
  // Scan the full alphabet instead of hardcoding C: and D:
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const drives = [];
  for (const letter of letters) {
    const drive = `${letter}:`;
    try {
      await fs.promises.access(drive + '\\');
      drives.push(drive);
    } catch {
      // Drive not present or not accessible
    }
  }
  return drives;
});

ipcMain.handle('fs:listDirectory', async (event, dirPath) => {
  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });

    const filtered = entries.filter(entry => {
      const lower = entry.name.toLowerCase();
      if (JUNCTION_POINTS.includes(lower)) {
        console.log(`Filtering out junction point: ${entry.name}`);
        return false;
      }
      if (entry.name.startsWith('.')) return false;
      return true;
    });

    // Fetch real stats (size + mtime) for each entry
    const results = await Promise.all(filtered.map(async entry => {
      const entryPath = path.join(dirPath, entry.name);
      let size = 0;
      let mtime = null;
      try {
        const stats = await fs.promises.stat(entryPath);
        size = stats.size;
        mtime = stats.mtimeMs;
      } catch {
        // Stat may fail for protected files; leave defaults
      }
      return {
        name: entry.name,
        isDirectory: entry.isDirectory(),
        path: entryPath,
        size,
        mtime
      };
    }));

    return results;
  } catch (error) {
    return { error: error.message };
  }
});

ipcMain.handle('fs:getFolderChildren', async (event, folderPath) => {
  try {
    const entries = await fs.promises.readdir(folderPath, { withFileTypes: true });
    const folders = entries
      .filter(entry => {
        if (!entry.isDirectory()) return false;
        if (entry.name.startsWith('.')) return false;
        // Apply same junction-point filter as listDirectory
        if (JUNCTION_POINTS.includes(entry.name.toLowerCase())) return false;
        return true;
      })
      .map(entry => ({
        name: entry.name,
        path: path.join(folderPath, entry.name)
      }));
    return folders;
  } catch (error) {
    return [];
  }
});

// Window control handlers
ipcMain.on('window:minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window:maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on('window:close', () => {
  if (mainWindow) mainWindow.close();
});

// File preview handler
ipcMain.handle('fs:getFilePreview', async (event, filePath) => {
  try {
    const ext = path.extname(filePath).toLowerCase();
    const imageExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.svg'];

    if (imageExtensions.includes(ext)) {
      const data = await fs.promises.readFile(filePath);
      const base64 = data.toString('base64');
      // Fix: .jpg must map to image/jpeg; .svg maps to image/svg+xml
      let mimeExt = ext.substring(1);
      if (mimeExt === 'jpg') mimeExt = 'jpeg';
      if (mimeExt === 'svg') mimeExt = 'svg+xml';
      return `data:image/${mimeExt};base64,${base64}`;
    }
    return null;
  } catch (error) {
    return null;
  }
});

// Text content handler — guards against reading huge files
ipcMain.handle('fs:getFileContent', async (event, filePath) => {
  try {
    const ext = path.extname(filePath).toLowerCase();
    const textExtensions = ['.txt', '.md', '.js', '.html', '.css', '.json', '.xml', '.log'];

    if (textExtensions.includes(ext)) {
      const MAX_SIZE = 1 * 1024 * 1024; // 1 MB guard
      const stats = await fs.promises.stat(filePath);
      if (stats.size > MAX_SIZE) {
        return `[File too large to preview — ${formatBytes(stats.size)} exceeds the 1 MB limit]`;
      }
      const content = await fs.promises.readFile(filePath, 'utf-8');
      return content;
    }
    return null;
  } catch (error) {
    return null;
  }
});

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
