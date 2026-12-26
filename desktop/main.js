// سوداروف EXE: يعمل محليًا بلا نت، والبيانات في userData عبر localStorage للمتصفح المدمج.
// المزامنة داخل التطبيق نفسه (sync.js) عند عودة الاتصال إن فعّلها المدير.
const { app, BrowserWindow, shell } = require('electron');
const fs = require('fs'), path = require('path');
// داخل الحزمة: app/index.html بجانب main.js في asar. في التطوير: ../index.html
const packaged = path.join(__dirname, 'app', 'index.html');
const entry = fs.existsSync(packaged) ? packaged : path.join(__dirname, '..', 'index.html');
function createWindow() {
  const win = new BrowserWindow({ width: 1280, height: 800, autoHideMenuBar: true,
    title: 'سودارووف الهندسية — نظام المخازن',
    webPreferences: { contextIsolation: true, nodeIntegration: false } });
  win.loadFile(entry);
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
