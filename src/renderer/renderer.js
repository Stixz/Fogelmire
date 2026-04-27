// FileBrowser Renderer Process

let currentPath = null;
let navigationHistory = [];
let historyIndex = -1;

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  initializeDriveBar();
  initializeTree();
  setupEventListeners();
  setupResizers();
  setupMouseGestures();
});

function setupEventListeners() {
  document.getElementById('btnRefresh').addEventListener('click', () => {
    if (currentPath) loadDirectory(currentPath);
  });

  document.getElementById('btnMinimize').addEventListener('click', () => {
    window.electronAPI.minimizeWindow();
  });

  document.getElementById('btnMaximize').addEventListener('click', () => {
    window.electronAPI.maximizeWindow();
  });

  document.getElementById('btnClose').addEventListener('click', () => {
    window.electronAPI.closeWindow();
  });

  // Keyboard navigation
  document.addEventListener('keydown', (e) => {
    const rows = [...document.querySelectorAll('#fileListBody tr')];
    if (rows.length === 0) return;

    const selected = document.querySelector('#fileListBody tr.selected');
    const selectedIndex = selected ? rows.indexOf(selected) : -1;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = rows[Math.min(selectedIndex + 1, rows.length - 1)];
      if (next) { selectFileRow(next); next.scrollIntoView({ block: 'nearest' }); }

    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = rows[Math.max(selectedIndex - 1, 0)];
      if (prev) { selectFileRow(prev); prev.scrollIntoView({ block: 'nearest' }); }

    } else if (e.key === 'Enter') {
      if (selected && selected.dataset.isDirectory === 'true') {
        loadDirectory(selected.dataset.path);
      }

    } else if (e.key === 'Backspace') {
      // Navigate up one level (but not above a drive root)
      if (currentPath && !currentPath.match(/^[A-Z]:\\$/i)) {
        const parentPath = currentPath.substring(0, currentPath.lastIndexOf('\\')) || currentPath.substring(0, 3);
        loadDirectory(parentPath);
      }
    }
  });
}

function setupResizers() {
  const treePanel = document.getElementById('treePanel');
  const rightPanel = document.getElementById('rightPanel');
  const contentWrapper = document.querySelector('.content-wrapper');

  // Left resizer: tree | (list + right)
  attachResizer(document.getElementById('resizerLeft'), (e) => {
    const rect = contentWrapper.getBoundingClientRect();
    const newWidth = e.clientX - rect.left;
    const min = 160;
    const max = rect.width - 400; // leave room for list + right panel
    if (newWidth >= min && newWidth <= max) {
      treePanel.style.width = newWidth + 'px';
    }
  });

  // Right resizer: list | right panel — adjusts right panel width from its right edge
  attachResizer(document.getElementById('resizerRight'), (e) => {
    const rect = contentWrapper.getBoundingClientRect();
    const newWidth = rect.right - e.clientX;
    const min = 200;
    const max = rect.width - (treePanel.offsetWidth + 200);
    if (newWidth >= min && newWidth <= max) {
      rightPanel.style.flex = '0 0 ' + newWidth + 'px';
    }
  });
}

function attachResizer(resizer, onMove) {
  let isResizing = false;
  resizer.addEventListener('mousedown', () => {
    isResizing = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  });
  document.addEventListener('mousemove', (e) => {
    if (!isResizing) return;
    onMove(e);
  });
  document.addEventListener('mouseup', () => {
    if (isResizing) {
      isResizing = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
  });
}

function setupMouseGestures() {
  // Attach to document to capture side buttons anywhere in the app
  document.addEventListener('auxclick', (e) => {
    // Button 3 = back side button, Button 4 = forward side button
    if (e.button === 3) {
      navigateBack();
      e.preventDefault();
    } else if (e.button === 4) {
      navigateForward();
      e.preventDefault();
    }
  });
}

function navigateBack() {
  if (historyIndex > 0) {
    historyIndex--;
    loadDirectory(navigationHistory[historyIndex], false);
  }
}

function navigateForward() {
  if (historyIndex < navigationHistory.length - 1) {
    historyIndex++;
    loadDirectory(navigationHistory[historyIndex], false);
  }
}

// Drive Bar
async function initializeDriveBar() {
  const drivesView = document.getElementById('drivesView');
  drivesView.innerHTML = '';

  const drives = await window.electronAPI.getDrives();

  for (const drive of drives) {
    const driveItem = createDriveItem(drive);
    drivesView.appendChild(driveItem);
  }
}

function createDriveItem(drive) {
  const item = document.createElement('div');
  item.className = 'drive-item';
  item.dataset.path = drive + '\\';

  item.innerHTML = `
    <span class="drive-icon">💾</span>
    <span class="drive-label">${drive}</span>
  `;

  item.addEventListener('click', () => {
    selectDriveItem(item);
    loadDirectory(drive + '\\');
  });

  return item;
}

function selectDriveItem(selectedItem) {
  document.querySelectorAll('.drive-item').forEach(item => item.classList.remove('selected'));
  selectedItem.classList.add('selected');
}

// ---------- Tree View ----------

async function initializeTree() {
  const container = document.getElementById('treeContainer');
  container.innerHTML = '';
  const drives = await window.electronAPI.getDrives();
  for (const drive of drives) {
    const drivePath = drive + '\\';
    const node = createTreeNode(drive, drivePath, '💾');
    container.appendChild(node);
  }
}

function createTreeNode(label, fullPath, icon = '📁') {
  const node = document.createElement('div');
  node.className = 'tree-node';
  node.dataset.path = fullPath;
  node.dataset.loaded = 'false';

  const row = document.createElement('div');
  row.className = 'tree-row';
  row.innerHTML = `
    <span class="tree-chevron">▶</span>
    <span class="tree-icon">${icon}</span>
    <span class="tree-label">${label}</span>
  `;

  const children = document.createElement('div');
  children.className = 'tree-children';

  const chevron = row.querySelector('.tree-chevron');

  chevron.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleTreeNode(node);
  });

  row.addEventListener('click', () => {
    selectTreeRow(row);
    loadDirectory(fullPath);
    if (!node.classList.contains('expanded')) {
      toggleTreeNode(node);
    }
  });

  node.appendChild(row);
  node.appendChild(children);
  return node;
}

async function toggleTreeNode(node) {
  const chevron = node.querySelector(':scope > .tree-row > .tree-chevron');
  const childrenEl = node.querySelector(':scope > .tree-children');
  const isExpanded = node.classList.toggle('expanded');
  chevron.classList.toggle('expanded', isExpanded);

  if (isExpanded && node.dataset.loaded === 'false') {
    childrenEl.innerHTML = '<div class="tree-loading">Loading…</div>';
    const folders = await window.electronAPI.getFolderChildren(node.dataset.path);
    childrenEl.innerHTML = '';
    if (folders.length === 0) {
      chevron.classList.add('empty');
    } else {
      for (const folder of folders) {
        childrenEl.appendChild(createTreeNode(folder.name, folder.path));
      }
    }
    node.dataset.loaded = 'true';
  }
}

function selectTreeRow(row) {
  document.querySelectorAll('.tree-row.selected').forEach(r => r.classList.remove('selected'));
  row.classList.add('selected');
}

// Expand the tree along a path and select the deepest matching node.
async function syncTreeToPath(targetPath) {
  if (!targetPath) return;
  const driveMatch = targetPath.match(/^([A-Z]:)/i);
  if (!driveMatch) return;
  const driveRoot = driveMatch[1].toUpperCase() + '\\';

  // Locate the drive node
  let node = [...document.querySelectorAll('#treeContainer > .tree-node')]
    .find(n => n.dataset.path.toUpperCase() === driveRoot);
  if (!node) return;

  // Build segment path list: e.g. ["C:\\", "C:\\Users", "C:\\Users\\Bob"]
  const normalized = targetPath.endsWith('\\') ? targetPath : targetPath + '\\';
  const rest = normalized.substring(driveRoot.length).replace(/\\$/, '');
  const segments = rest ? rest.split('\\') : [];

  let currentPath = driveRoot;
  // Ensure drive node is expanded so its children are loaded
  if (!node.classList.contains('expanded')) {
    await toggleTreeNode(node);
  }

  for (const seg of segments) {
    currentPath = currentPath.endsWith('\\') ? currentPath + seg : currentPath + '\\' + seg;
    const child = [...node.querySelectorAll(':scope > .tree-children > .tree-node')]
      .find(n => n.dataset.path.toLowerCase() === currentPath.toLowerCase());
    if (!child) break;
    if (!child.classList.contains('expanded')) {
      await toggleTreeNode(child);
    }
    node = child;
  }

  const finalRow = node.querySelector(':scope > .tree-row');
  if (finalRow) {
    selectTreeRow(finalRow);
    finalRow.scrollIntoView({ block: 'nearest' });
  }
}

function updatePanelContent(name, filePath, isDirectory, size, date) {
  const panelContent = document.getElementById('panelContent');
  const panelPreview = document.getElementById('panelPreview');

  if (!name) {
    panelContent.innerHTML = '<p class="panel-placeholder">Select a file to view details</p>';
    panelPreview.innerHTML = '<p class="preview-placeholder">Select a file to preview</p>';
    return;
  }

  const abbr = isDirectory ? 'DIR' : getFileAbbr(name);
  const type = isDirectory ? 'Folder' : getFileType(name);
  const sizeStr = isDirectory ? '-' : formatSize(size);
  const dateStr = date ? date.toLocaleString() : '-';

  panelContent.innerHTML = `
    <div class="panel-details">
      <div class="panel-abbr">${abbr}</div>
      <div class="panel-info">
        <div class="panel-filename">${name}</div>
        <div class="panel-meta">
          <span class="panel-type">${type}</span>
          <span class="panel-size">${sizeStr}</span>
          <span class="panel-date">${dateStr}</span>
        </div>
        <div class="panel-path">${filePath}</div>
      </div>
    </div>
  `;

  updatePreview(name, filePath, isDirectory);
}

async function updatePreview(name, filePath, isDirectory) {
  const panelPreview = document.getElementById('panelPreview');

  if (isDirectory) {
    panelPreview.innerHTML = '<p class="preview-placeholder">Folder - no preview available</p>';
    return;
  }

  const ext = name.split('.').pop().toLowerCase();

  // Image preview — includes svg now that main.js handles it
  if (['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'svg'].includes(ext)) {
    try {
      const dataUrl = await window.electronAPI.getFilePreview(filePath);
      if (dataUrl) {
        panelPreview.innerHTML = `<img src="${dataUrl}" alt="${name}" style="max-width: 100%; max-height: 100%; object-fit: contain;">`;
      } else {
        panelPreview.innerHTML = '<p class="preview-placeholder">Could not load image preview</p>';
      }
    } catch {
      panelPreview.innerHTML = '<p class="preview-placeholder">Error loading preview</p>';
    }
  }
  // Text file preview
  else if (['txt', 'md', 'js', 'html', 'css', 'json', 'xml', 'log'].includes(ext)) {
    try {
      const content = await window.electronAPI.getFileContent(filePath);
      if (content) {
        const previewText = content.length > 1000 ? content.substring(0, 1000) + '...' : content;
        panelPreview.innerHTML = `<pre style="white-space: pre-wrap; word-wrap: break-word; font-size: 11px; color: var(--text-primary);">${escapeHtml(previewText)}</pre>`;
      } else {
        panelPreview.innerHTML = '<p class="preview-placeholder">Could not load text preview</p>';
      }
    } catch {
      panelPreview.innerHTML = '<p class="preview-placeholder">Error loading preview</p>';
    }
  }
  // Other file types
  else {
    panelPreview.innerHTML = `<p class="preview-placeholder">No preview available for ${ext.toUpperCase()} files</p>`;
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// List View
async function loadDirectory(dirPath, addToHistory = true) {
  currentPath = dirPath;

  // Add to navigation history
  if (addToHistory) {
    if (historyIndex < navigationHistory.length - 1) {
      navigationHistory = navigationHistory.slice(0, historyIndex + 1);
    }
    navigationHistory.push(dirPath);
    historyIndex = navigationHistory.length - 1;
  }

  // Update breadcrumb
  document.getElementById('breadcrumb').textContent = dirPath === 'Computer' ? 'Computer' : dirPath;

  // Sync the tree view to reflect the current path
  syncTreeToPath(dirPath);

  const result = await window.electronAPI.listDirectory(dirPath);
  const tbody = document.getElementById('fileListBody');
  tbody.innerHTML = '';

  if (result.error) {
    const errorRow = document.createElement('tr');
    errorRow.innerHTML = `<td colspan="3" class="empty-state">Error: ${result.error}</td>`;
    tbody.appendChild(errorRow);
    return;
  }

  // Add ".." parent directory entry (except at drive roots)
  if (!dirPath.match(/^[A-Z]:\\$/i)) {
    const parentPath = dirPath.substring(0, dirPath.lastIndexOf('\\')) || dirPath.substring(0, 3);
    tbody.appendChild(createFileRow('..', true, parentPath, 0, null));
  }

  if (result.length === 0) {
    const emptyRow = document.createElement('tr');
    emptyRow.innerHTML = `<td colspan="3" class="empty-state">This folder is empty</td>`;
    tbody.appendChild(emptyRow);
    return;
  }

  // Sort folders first, then files alphabetically
  const sorted = result.sort((a, b) => {
    if (a.isDirectory === b.isDirectory) return a.name.localeCompare(b.name);
    return a.isDirectory ? -1 : 1;
  });

  for (const entry of sorted) {
    const date = entry.mtime ? new Date(entry.mtime) : null;
    tbody.appendChild(createFileRow(entry.name, entry.isDirectory, entry.path, entry.size, date));
  }
}

function createFileRow(name, isDirectory, filePath, size, date) {
  const row = document.createElement('tr');
  row.dataset.path = filePath;
  row.dataset.isDirectory = isDirectory;
  // Store name explicitly so selectFileRow doesn't need to parse DOM text
  row.dataset.name = name;
  row.dataset.size = size;
  row.dataset.mtime = date ? date.getTime() : '';

  const abbr = isDirectory ? 'DIR' : getFileAbbr(name);
  const sizeStr = isDirectory ? '-' : formatSize(size);
  const dateStr = date ? date.toLocaleString() : '-';

  row.innerHTML = `
    <td><span class="file-abbr">${abbr}</span>${name}</td>
    <td style="text-align: right;">${sizeStr}</td>
    <td>${dateStr}</td>
  `;

  row.addEventListener('click', () => selectFileRow(row));
  row.addEventListener('dblclick', () => {
    if (isDirectory) loadDirectory(filePath);
  });

  return row;
}

function selectFileRow(row) {
  document.querySelectorAll('#fileListBody tr').forEach(r => r.classList.remove('selected'));
  row.classList.add('selected');

  // Read stored data attributes — no DOM text parsing needed
  const name = row.dataset.name;
  const filePath = row.dataset.path;
  const isDirectory = row.dataset.isDirectory === 'true';
  const size = parseInt(row.dataset.size, 10) || 0;
  const date = row.dataset.mtime ? new Date(parseInt(row.dataset.mtime, 10)) : null;

  updatePanelContent(name, filePath, isDirectory, size, date);
}

function getFileAbbr(filename) {
  const ext = filename.split('.').pop().toLowerCase();
  const abbrs = {
    'txt': 'TXT', 'md': 'MD', 'js': 'JS', 'html': 'HTM', 'css': 'CSS',
    'json': 'JSON', 'png': 'PNG', 'jpg': 'JPG', 'jpeg': 'JPG', 'gif': 'GIF',
    'svg': 'SVG', 'pdf': 'PDF', 'zip': 'ZIP', 'exe': 'EXE',
    'doc': 'DOC', 'docx': 'DOC', 'xls': 'XLS', 'xlsx': 'XLS',
    'ppt': 'PPT', 'pptx': 'PPT', 'mp3': 'MP3', 'mp4': 'MP4',
    'avi': 'AVI', 'mkv': 'MKV'
  };
  return abbrs[ext] || ext.toUpperCase().substring(0, 4);
}

function getFileType(filename) {
  if (filename === '..') return 'Folder';
  const ext = filename.split('.').pop().toLowerCase();
  const types = {
    'txt': 'Text Document', 'md': 'Markdown', 'js': 'JavaScript',
    'html': 'HTML Document', 'css': 'CSS Stylesheet', 'json': 'JSON',
    'png': 'PNG Image', 'jpg': 'JPEG Image', 'jpeg': 'JPEG Image',
    'gif': 'GIF Image', 'svg': 'SVG Image', 'pdf': 'PDF Document',
    'zip': 'Compressed Archive', 'exe': 'Application'
  };
  return types[ext] || `${ext.toUpperCase()} File`;
}

function formatSize(bytes) {
  if (bytes < 0) return '-';
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}
