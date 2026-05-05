// ============================================================
// EmpMonitor Mac Agent — for testing on macOS
// ============================================================
// Run: node agent-mac.js "http://SERVER_IP:3001" "Employee Name" "admin123"
// ============================================================

const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const http = require('http');
const crypto = require('crypto');

// ============================================================
// CONFIGURATION
// ============================================================
const CONFIG_DIR = path.join(os.homedir(), '.empmonitor');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
const QUEUE_FILE = path.join(CONFIG_DIR, 'queue.json');
const SCREENSHOT_DIR = path.join(CONFIG_DIR, 'screenshots');
const LOG_FILE = path.join(CONFIG_DIR, 'agent-mac.log');

if (!fs.existsSync(CONFIG_DIR)) fs.mkdirSync(CONFIG_DIR, { recursive: true });
if (!fs.existsSync(SCREENSHOT_DIR)) fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

let config = {
  serverUrl: process.argv[2] || 'http://localhost:3001',
  deviceId: null,
  employeeName: process.argv[3] || os.hostname(),
  agentPassword: process.argv[4] || 'admin@123',
  trackingInterval: 5,
  screenshotInterval: 300,
  uploadInterval: 30,
  idleThreshold: 120,
};

if (fs.existsSync(CONFIG_FILE)) {
  try {
    const saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    config = Object.assign({}, config, saved);
  } catch (e) {}
}

function saveConfig() {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}

function log(msg) {
  const line = '[' + new Date().toISOString() + '] ' + msg;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, line + '\n');
  } catch (e) {}
}

// ============================================================
// HTTP CLIENT
// ============================================================
function httpRequest(url, method, body) {
  return new Promise(function(resolve, reject) {
    var parsedUrl = new URL(url);
    var client = parsedUrl.protocol === 'https:' ? https : http;
    var options = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      method: method || 'GET',
      headers: { 'Content-Type': 'application/json' },
    };

    var req = client.request(options, function(res) {
      var data = '';
      res.on('data', function(chunk) { data += chunk; });
      res.on('end', function() {
        try { resolve({ status: res.statusCode, data: JSON.parse(data) }); }
        catch (e) { resolve({ status: res.statusCode, data: data }); }
      });
    });

    req.on('error', reject);
    req.setTimeout(10000, function() { req.destroy(); reject(new Error('Timeout')); });
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// Upload screenshot via multipart
function uploadFile(url, filepath, fields) {
  return new Promise(function(resolve, reject) {
    var boundary = '----FormBoundary' + Date.now();
    var parsedUrl = new URL(url);
    var client = parsedUrl.protocol === 'https:' ? https : http;
    var filename = path.basename(filepath);
    var fileData = fs.readFileSync(filepath);

    var body = '';
    Object.keys(fields || {}).forEach(function(key) {
      body += '--' + boundary + '\r\nContent-Disposition: form-data; name="' + key + '"\r\n\r\n' + fields[key] + '\r\n';
    });
    var fileHeader = '--' + boundary + '\r\nContent-Disposition: form-data; name="screenshot"; filename="' + filename + '"\r\nContent-Type: image/png\r\n\r\n';
    var fileFooter = '\r\n--' + boundary + '--\r\n';

    var bodyBuffer = Buffer.concat([
      Buffer.from(body + fileHeader),
      fileData,
      Buffer.from(fileFooter)
    ]);

    var options = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || 80,
      path: parsedUrl.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'multipart/form-data; boundary=' + boundary,
        'Content-Length': bodyBuffer.length,
      },
    };

    var req = client.request(options, function(res) {
      var data = '';
      res.on('data', function(c) { data += c; });
      res.on('end', function() { resolve({ status: res.statusCode, data: data }); });
    });
    req.on('error', reject);
    req.write(bodyBuffer);
    req.end();
  });
}

// ============================================================
// OFFLINE QUEUE
// ============================================================
var eventQueue = [];
var screenshotQueue = [];

function loadQueue() {
  try {
    if (fs.existsSync(QUEUE_FILE)) {
      var data = JSON.parse(fs.readFileSync(QUEUE_FILE, 'utf8'));
      eventQueue = data.events || [];
      screenshotQueue = data.screenshots || [];
    }
  } catch (e) {}
}

function saveQueue() {
  try {
    fs.writeFileSync(QUEUE_FILE, JSON.stringify({ events: eventQueue, screenshots: screenshotQueue }));
  } catch (e) {}
}

// ============================================================
// DEVICE REGISTRATION
// ============================================================
function registerDevice() {
  return new Promise(function(resolve) {
    if (config.deviceId) {
      log('Device already registered: ' + config.deviceId);
      resolve();
      return;
    }

    httpRequest(config.serverUrl + '/api/devices/register', 'POST', {
      hostname: os.hostname(),
      os: 'macOS ' + os.release(),
      employeeName: config.employeeName,
      agentVersion: '2.1.0-mac',
      agentPassword: config.agentPassword,
    }).then(function(res) {
      if (res.status === 201) {
        config.deviceId = res.data.deviceId;
        saveConfig();
        log('✅ Registered as ' + config.deviceId);
      } else {
        log('❌ Registration failed: ' + JSON.stringify(res.data));
        config.deviceId = 'MAC-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        saveConfig();
      }
      resolve();
    }).catch(function(err) {
      log('❌ Cannot reach server: ' + err.message);
      config.deviceId = 'MAC-' + crypto.randomBytes(4).toString('hex').toUpperCase();
      saveConfig();
      resolve();
    });
  });
}

// ============================================================
// ACTIVE WINDOW TRACKING (macOS — osascript)
// ============================================================
var currentApp = null;
var currentTitle = null;
var sessionStart = null;

function getActiveWindow() {
  return new Promise(function(resolve) {
    // Get front app name and window title via AppleScript
    var cmd = "osascript -e 'tell application \"System Events\" to get name of first process whose frontmost is true' 2>/dev/null";
    exec(cmd, { timeout: 5000 }, function(err, stdout) {
      if (err || !stdout.trim()) { resolve({ appName: 'Finder', windowTitle: 'Desktop' }); return; }
      var appName = stdout.trim();

      // Get window title
      var titleCmd = "osascript -e 'tell application \"" + appName + "\" to get name of front window' 2>/dev/null";
      exec(titleCmd, { timeout: 3000 }, function(err2, stdout2) {
        resolve({
          appName: appName,
          windowTitle: (stdout2 || '').trim() || appName,
        });
      });
    });
  });
}

function categorizeApp(appName) {
  var name = (appName || '').toLowerCase();
  var productive = ['code', 'xcode', 'terminal', 'iterm', 'slack', 'teams', 'outlook', 'excel', 'word', 'powerpoint', 'numbers', 'pages', 'keynote', 'figma', 'postman', 'notion', 'chrome', 'safari', 'firefox', 'arc'];
  var unproductive = ['spotify', 'whatsapp', 'telegram', 'discord', 'steam', 'vlc', 'netflix', 'youtube', 'photos', 'music'];
  if (productive.some(function(p) { return name.includes(p); })) return 'productive';
  if (unproductive.some(function(u) { return name.includes(u); })) return 'unproductive';
  if (name === 'idle') return 'idle';
  return 'neutral';
}

function trackWindow() {
  return getActiveWindow().then(function(win) {
    if (!win) return;
    if (win.appName === currentApp && win.windowTitle === currentTitle) return;

    if (currentApp && sessionStart) {
      var duration = Math.floor((Date.now() - sessionStart) / 1000);
      if (duration >= 3) {
        eventQueue.push({
          deviceId: config.deviceId,
          appName: currentApp,
          windowTitle: currentTitle,
          category: categorizeApp(currentApp),
          duration: duration,
          timestamp: new Date(sessionStart).toISOString(),
          endTime: new Date().toISOString(),
          icon: '📱',
        });
      }
    }

    currentApp = win.appName;
    currentTitle = win.windowTitle;
    sessionStart = Date.now();
    log('📱 App: ' + currentApp + ' — ' + currentTitle);
  }).catch(function() {});
}

// ============================================================
// SCREENSHOT CAPTURE (macOS — screencapture)
// ============================================================
function captureScreenshot() {
  var filename = 'ss_' + Date.now() + '.png';
  var filepath = path.join(SCREENSHOT_DIR, filename);

  // macOS built-in screencapture command
  exec('screencapture -x -D 1 "' + filepath + '"', { timeout: 10000 }, function(err) {
    if (err) { log('Screenshot error: ' + err.message); return; }
    if (fs.existsSync(filepath)) {
      screenshotQueue.push({
        filepath: filepath,
        appName: currentApp || 'Unknown',
        windowTitle: currentTitle || '',
      });
      log('📸 Screenshot captured: ' + filename);

      // Keep last 20 only
      try {
        var files = fs.readdirSync(SCREENSHOT_DIR);
        if (files.length > 20) {
          files.sort().slice(0, files.length - 20).forEach(function(f) {
            try { fs.unlinkSync(path.join(SCREENSHOT_DIR, f)); } catch (e) {}
          });
        }
      } catch (e) {}
    }
  });
}

// ============================================================
// IDLE DETECTION (macOS — ioreg)
// ============================================================
var isIdle = false;

function checkIdle() {
  return new Promise(function(resolve) {
    // Get HIDIdleTime from ioreg (returns nanoseconds)
    exec("ioreg -c IOHIDSystem | awk '/HIDIdleTime/ {print $NF/1000000000; exit}'", { timeout: 5000 }, function(err, stdout) {
      if (err) { resolve(0); return; }
      resolve(Math.floor(parseFloat(stdout.trim()) || 0));
    });
  });
}

// ============================================================
// DATA UPLOAD
// ============================================================
function uploadData() {
  if (!config.deviceId) return;

  // Upload activity events
  if (eventQueue.length > 0) {
    var batch = eventQueue.splice(0, 50);
    httpRequest(config.serverUrl + '/api/activity', 'POST', {
      deviceId: config.deviceId,
      events: batch,
    }).then(function() {
      log('📤 Uploaded ' + batch.length + ' events');
    }).catch(function(err) {
      eventQueue.unshift.apply(eventQueue, batch);
      log('⚠️ Upload failed: ' + err.message);
    });
  }

  // Upload screenshots
  if (screenshotQueue.length > 0) {
    var ss = screenshotQueue.shift();
    if (ss && fs.existsSync(ss.filepath)) {
      uploadFile(config.serverUrl + '/api/screenshots', ss.filepath, {
        deviceId: config.deviceId,
        appName: ss.appName || '',
        windowTitle: ss.windowTitle || '',
      }).then(function() {
        log('📤 Uploaded screenshot');
        try { fs.unlinkSync(ss.filepath); } catch (e) {}
      }).catch(function() {
        screenshotQueue.unshift(ss);
      });
    }
  }

  // Heartbeat
  httpRequest(config.serverUrl + '/api/devices/' + config.deviceId + '/heartbeat', 'POST', {}).catch(function() {});

  saveQueue();
}

// ============================================================
// LIVE STREAMING — Real-time screen capture (macOS)
// ============================================================
var isLiveMode = false;
var liveInterval = null;

function checkLiveMode() {
  if (!config.deviceId) return;
  httpRequest(config.serverUrl + '/api/live/check/' + config.deviceId).then(function(res) {
    if (res.data && res.data.live === true) {
      if (!isLiveMode) {
        isLiveMode = true;
        log('🔴 LIVE MODE ON — Admin is watching');
        startLiveStream();
      }
    } else {
      if (isLiveMode) {
        isLiveMode = false;
        log('⏹️ LIVE MODE OFF');
        stopLiveStream();
      }
    }
  }).catch(function() {});
}

function startLiveStream() {
  if (liveInterval) clearInterval(liveInterval);
  liveInterval = setInterval(captureLiveFrame, 2000);
  captureLiveFrame(); // Send first frame immediately
}

function stopLiveStream() {
  if (liveInterval) {
    clearInterval(liveInterval);
    liveInterval = null;
  }
}

function captureLiveFrame() {
  var tmpFile = path.join(os.tmpdir(), 'empmon_live.png');

  // macOS screencapture: -x = no sound, -t png = format
  exec('screencapture -x -D 1 -t png "' + tmpFile + '"', { timeout: 5000 }, function(err) {
    if (err) { log('Live capture error: ' + err.message); return; }
    try {
      if (!fs.existsSync(tmpFile)) return;
      var data = fs.readFileSync(tmpFile);
      var base64 = data.toString('base64');
      log('📺 Sending live frame (' + Math.round(data.length / 1024) + 'KB)...');
      httpRequest(config.serverUrl + '/api/live/frame', 'POST', {
        deviceId: config.deviceId,
        frame: 'data:image/png;base64,' + base64,
        appName: currentApp || 'Mac Desktop',
        windowTitle: currentTitle || '',
        isIdle: isIdle,
      }).then(function() {
        log('✅ Live frame sent!');
      }).catch(function(e) {
        log('❌ Frame send failed: ' + e.message);
      });
    } catch (e) {
      log('Live frame read error: ' + e.message);
    }
  });
}

// ============================================================
// MAIN
// ============================================================
function main() {
  log('🚀 EmpMonitor Mac Agent starting...');
  log('📡 Server: ' + config.serverUrl);
  log('👤 Employee: ' + config.employeeName);

  loadQueue();

  registerDevice().then(function() {
    log('✅ Agent running — Device: ' + config.deviceId);

    // Track active window every 5 seconds
    setInterval(function() {
      checkIdle().then(function(idleSeconds) {
        if (idleSeconds >= config.idleThreshold) {
          if (!isIdle) {
            isIdle = true;
            currentApp = 'Idle';
            currentTitle = 'System Idle';
            sessionStart = Date.now();
            log('💤 Idle: ' + idleSeconds + 's');
          }
        } else {
          if (isIdle) { isIdle = false; log('🔄 Back from idle'); }
          trackWindow();
        }
      }).catch(function() { trackWindow(); });
    }, config.trackingInterval * 1000);

    // Screenshot every 5 minutes
    setInterval(function() {
      if (!isIdle) captureScreenshot();
    }, config.screenshotInterval * 1000);

    // Upload every 30 seconds
    setInterval(uploadData, config.uploadInterval * 1000);

    // Check live mode every 3 seconds
    setInterval(checkLiveMode, 3000);

    // First screenshot after 5 seconds
    setTimeout(captureScreenshot, 5000);

    log('✅ All trackers started!');
    log('📺 Live streaming ready — open the dashboard Live View to start!');
  });
}

main();
