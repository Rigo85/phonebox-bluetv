const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { execFileSync, spawn } = require('node:child_process');
const readline = require('node:readline');
const { createInterface } = require('node:readline/promises');
const { isIPv4 } = require('node:net');

const templatePath = path.join(__dirname, 'Home-BlueTV.plantilla.json');
const urlMarker = '{{HIRMOS_URL_LOCAL}}';
const controlActions = new Set(['previous', 'play', 'pause', 'next']);
const terminalText = value => String(value).replace(/[\x00-\x1f\x7f-\x9f]/g, ' ');

function replaceCardUrl(layout, oldUrl, newUrl) {
  if (layout.phonebox !== 'pages' || layout.version !== 1 || layout.pages?.length !== 1)
    throw new Error('En Páginas, selecciona el Home y usa Exportar página.');
  const cards = layout.pages[0].widgets.filter(w => w.type === 'html' && w.options?.url === oldUrl);
  if (cards.length !== 1) throw new Error('Se esperaba una tarjeta Hirmos con la dirección indicada en esta página.');
  cards[0].options.url = newUrl;
  delete cards[0].options.html; // The external card supersedes the old inline mock.
  return layout;
}

function homePage(cardUrl) {
  return replaceCardUrl(JSON.parse(fs.readFileSync(templatePath)),urlMarker,cardUrl);
}

function updateTemplate(exportPath) {
  const cardPath = path.join(os.homedir(),'.local/share/phonebox-hirmos/Tarjeta.txt');
  const localUrl = fs.readFileSync(cardPath,'utf8').trim();
  const key = new URL(localUrl).hash.slice(1);
  if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Revisa la dirección que generó el conector en Tarjeta.txt.');
  const exported = JSON.parse(fs.readFileSync(exportPath,'utf8'));
  replaceCardUrl(exported,localUrl,urlMarker);
  const json = JSON.stringify({phonebox:'pages',version:1,pages:exported.pages},null,2) + '\n';
  if (json.includes(key)) throw new Error('Otra parte de la página conserva la clave local. Revisa la exportación.');
  const tmp = templatePath + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(tmp,json,{flag:'wx'});
    fs.renameSync(tmp,templatePath);
  } finally { fs.rmSync(tmp,{force:true}); }
  console.log('Plantilla actualizada: ' + templatePath);
}

function desktopMedia() {
  const child = spawn('/usr/bin/python3', [path.join(__dirname, 'hirmos-mpris.py')], {stdio:['pipe','pipe','pipe']});
  const pending = new Map();
  const lines = readline.createInterface({input:child.stdout});
  let ended = null, detail = '', seq = 0;
  function end(error) {
    ended = error;
    for (const job of pending.values()) job.reject(error);
    pending.clear();
  }
  child.stderr.on('data', chunk => { detail = (detail + chunk).slice(-1024); });
  child.on('error', end);
  child.stdin.on('error', end);
  child.on('close', () => end(new Error(detail.trim() || 'La sesión multimedia se cerró.')));
  lines.on('line', line => {
    const result = JSON.parse(line);
    const job = pending.get(result.id);
    if (!job) return;
    pending.delete(result.id);
    if (result.error) job.reject(new Error(result.error));
    else job.resolve(result.value);
  });
  function call(kind, args = {}) {
    if (ended) return Promise.reject(ended);
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, {resolve,reject});
      child.stdin.write(JSON.stringify({id,kind,...args}) + '\n');
    });
  }
  return {call, state:() => call('state'), control:(action,anchor) =>
    controlActions.has(action) ? call('control',{action,anchor}) : 400, close:() => child.stdin.end()};
}

async function chooseSource(sources, args) {
  if (!sources.length) throw new Error('Pon una canción en Hirmos en esta PC y vuelve a ejecutar el comando. El escritorio aún no muestra un reproductor compatible.');
  if (args.length) {
    const chosen = sources.find(s => s.name === args[1]);
    if (args.length === 2 && args[0] === '--player' && chosen) return chosen;
    throw new Error('La sesión indicada ya no está disponible. Ejecuta el comando sin argumentos para ver las actuales.');
  }
  const named = sources.filter(s => s.verified);
  if (named.length === 1) return named[0];
  console.log('Sesiones multimedia de esta PC:');
  sources.forEach((s,i) => console.log(terminalText((i+1) + '. ' + s.identity + ' · ' + [s.artist,s.title].filter(Boolean).join(' — ') + '  [' + s.name + ']')));
  if (!process.stdin.isTTY) throw new Error('Ejecuta el script en una terminal normal para elegir la canción de Hirmos, o añade --player y el nombre entre corchetes.');
  const rl = createInterface({input:process.stdin, output:process.stdout});
  try {
    const answer = await rl.question('¿Cuál está reproduciendo Hirmos? Escribe el número: ');
    if (!/^[1-9][0-9]*$/.test(answer.trim()) || !sources[Number(answer)-1]) throw new Error('No se seleccionó ningún reproductor.');
    return sources[Number(answer)-1];
  } finally { rl.close(); }
}

function serveCard(remote, key, address) {
  const html = fs.readFileSync(path.join(__dirname, 'hirmos-card.html'));
  return http.createServer(async (req, res) => {
    function send(code, type, data = '') {
      res.writeHead(code, {'Content-Type':type, 'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer',
        'X-Content-Type-Options':'nosniff'});
      res.end(data);
    }
    if (req.headers.host !== address) return send(403,'text/plain');
    if (req.method === 'GET' && req.url === '/') return send(200,'text/html; charset=utf-8',html);
    if (req.headers.authorization !== 'Bearer ' + key) return send(403,'text/plain');
    if (req.method === 'GET' && req.url === '/state') {
      try { return send(200,'application/json',JSON.stringify(await remote.state())); }
      catch { return send(503,'text/plain'); }
    }
    if (req.method !== 'POST' || req.url !== '/control') return send(404,'text/plain');
    if (req.headers['content-type'] !== 'application/json') return send(415,'text/plain');
    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (Buffer.byteLength(body) > 1024) return send(413,'text/plain');
      }
      const {action, anchor} = JSON.parse(body);
      try { return send(await remote.control(action, anchor),'text/plain'); }
      catch { return send(503,'text/plain'); }
    } catch { return send(400,'text/plain'); }
  });
}

async function start() {
  const configFile = path.join(__dirname, '.env.local');
  if (fs.existsSync(configFile)) process.loadEnvFile(configFile);
  const serverIp = process.env.BLUETV_IP || '';
  const port = Number(process.env.HIRMOS_CARD_PORT || 18780);
  if (!isIPv4(serverIp)) throw new Error('Configura BLUETV_IP en .env.local con la IPv4 del servidor PhoneBox.');
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('HIRMOS_CARD_PORT debe ser un puerto entre 1024 y 65535.');
  const media = desktopMedia();
  let server;
  try {
    const source = await chooseSource(await media.call('list'), process.argv.slice(2));
    if (!await media.call('select', {name:source.name, owner:source.owner, anchor:source.anchor})) throw new Error('La sesión cambió. Vuelve a elegir el reproductor.');
    if (!source.verified) console.log('El navegador comparte una sesión multimedia. Si otra pestaña toma esa sesión, también cambiará lo que muestra la tarjeta.');
    server = await startCard(media, serverIp, port);
    console.log(terminalText('Reproductor conectado: ' + source.identity + ' · ' + source.title));
  } catch (error) { media.close(); throw error; }
  const stop = () => { server.close(); server.closeAllConnections(); media.close(); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

async function startCard(media, serverIp, port) {
  const dir = path.join(os.homedir(),'.local/share/phonebox-hirmos');
  fs.mkdirSync(dir, {recursive:true,mode:0o700});
  const identityPath = path.join(dir,'identidad.json');
  try {
    fs.writeFileSync(identityPath,JSON.stringify({key:randomBytes(32).toString('hex')}),
      {flag:'wx',mode:0o600});
  } catch (e) { if (e.code !== 'EEXIST') throw e; }
  const {key} = JSON.parse(fs.readFileSync(identityPath));
  if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)) throw new Error('La clave local de la tarjeta no es válida.');
  const route = JSON.parse(execFileSync('ip',['-j','-4','route','get',serverIp]));
  const host = route[0]?.prefsrc || route[0]?.src;
  if (!host) throw Error('No se encontró la interfaz de red que conecta con BlueTV.');
  const address = host + ':' + port;
  const server = serveCard(media,key,address);
  try {
    await new Promise((ok, fail) => { server.once('error', fail); server.listen(port,host,ok); });
    const cardUrl = 'http://' + address + '/#' + key;
    const cardPath = path.join(dir,'Tarjeta.txt');
    fs.writeFileSync(cardPath + '.tmp',cardUrl + '\n',{mode:0o600});
    fs.renameSync(cardPath + '.tmp',cardPath);
    const layoutPath = path.join(dir,'Home-Hirmos.json');
    fs.writeFileSync(layoutPath + '.tmp',JSON.stringify(homePage(cardUrl),null,2),{mode:0o600});
    fs.renameSync(layoutPath + '.tmp', layoutPath);
    console.log('Para conectar la tarjeta existente, copia la línea de este archivo en el campo de dirección web del widget:\n' + cardPath);
    console.log('Deja esta terminal abierta mientras pruebas la tarjeta. Ctrl+C termina la prueba.');
    return server;
  } catch (e) { server.close(); throw e; }
}
module.exports = {homePage, chooseSource, serveCard};
if (require.main === module) {
  (async () => {
    if (process.argv[2] !== '--actualizar-plantilla') return start();
    if (process.argv.length !== 4) throw new Error('Indica el archivo que descargaste con Exportar página.');
    updateTemplate(process.argv[3]);
  })().catch(e => {console.error(e.message); process.exitCode=1;});
}
