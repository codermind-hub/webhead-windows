const { contextBridge, ipcRenderer } = require('electron');
const call = name => (...args) => ipcRenderer.invoke(name, ...args);
ipcRenderer.on('sound', e => window.postMessage('sound', '*', e.ports)); // the microphone page's line to the listening process
const on = name => fn => { ipcRenderer.on(name, (_, value) => fn(value)); };
contextBridge.exposeInMainWorld('webhead', {
  state: call('state'), save: call('save'), apps: call('apps'), icons: call('icons'), browse: call('browse'),
  key: call('key'), recording: call('recording'), try: call('try'), train: call('train'), login: call('login'), stageState: call('stage'),
  ear: message => ipcRenderer.send('ear', message), lens: message => ipcRenderer.send('lens', message), stage: message => ipcRenderer.send('stage', message),
  onDo: on('do'), onConfig: on('config'), onNews: on('news'),
});
