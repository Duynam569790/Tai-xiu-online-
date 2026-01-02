const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const QRCode = require('qrcode');

const app = express();
const server = http.createServer(app);

server.timeout = 600000;
server.keepAliveTimeout = 600000;
server.headersTimeout = 610000;

const io = socketIO(server, {
  pingInterval: 2000,
  pingTimeout: 5000,
  upgradeTimeout: 10000,
  transports: ['polling', 'websocket'],
  maxHttpBufferSize: 5e9,
  perMessageDeflate: false,
  httpCompression: false,
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(express.json({ limit: '5gb' }));
app.use(express.urlencoded({ limit: '5gb', extended: true }));

const DB_FILE = path.join(__dirname, 'db.json');
const VIDEOS_DIR = path.join(__dirname, 'videos');
const QRCODE_DIR = path.join(__dirname, 'uploads', 'qrcodes');

if (!fs.existsSync(VIDEOS_DIR)) {
  fs.mkdirSync(VIDEOS_DIR);
}

if (!fs.existsSync(QRCODE_DIR)) {
  fs.mkdirSync(QRCODE_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, VIDEOS_DIR);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const qrcodeStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, QRCODE_DIR);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'qr-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024 * 1024
  },
  fileFilter: function (req, file, cb) {
    if (file.mimetype.startsWith('video/')) {
      cb(null, true);
    } else {
      cb(new Error('Only video files are allowed!'), false);
    }
  }
});

const uploadQRCode = multer({ 
  storage: qrcodeStorage,
  limits: {
    fileSize: 10 * 1024 * 1024
  },
  fileFilter: function (req, file, cb) {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

const sessions = new Map();
const onlineUsers = new Map();
const userSessions = new Map(); // Track userId -> {sessionId, socketId} for single session enforcement
let isBettingOpen = false;
let isPlayerVideoControlLocked = true;
let lastAnnounceTime = null; // Thời gian công bố kết quả gần nhất
const RESULT_REVEAL_DELAY = 0; // 0 giây delay - mở cửa NGAY LẬP TỨC sau khi công bố
let expectedCloseAtTimestamp = null; // Timestamp tuyệt đối khi sẽ đóng cửa (cho auto-lock)

// ✅ TRACK VIDEO STATE - để gửi lại cho người chơi mới vào
let currentVideoUrl = null;
let currentVideoTime = 0;
let isVideoPlaying = false;

// ✅ THEO DÕI SESSION NHÀ CÁI - tính tỉ lệ thắng/thua theo tiền cược
let houseSession = {
  totalRounds: 0,           // Tổng số ván
  houseProfit: 0,           // Tổng lãi nhà cái (dương = lãi, âm = lỗ)
  totalBetAmount: 0,        // Tổng tiền đã cược
  roundsWon: 0,             // Số ván nhà cái thắng
  roundsLost: 0,            // Số ván nhà cái thua
  targetWinRate: 70,        // Tỉ lệ thắng mục tiêu (%)
  startTime: Date.now()
};

// Session timeout: 24 giờ
const SESSION_TIMEOUT = 24 * 60 * 60 * 1000;

app.use((req, res, next) => {
  if (req.path === '/db.json') {
    return res.status(403).send('Forbidden');
  }
  next();
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

// Route để hiển thị mã QR cho admin
app.get('/admin-qr', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin-qr.html'));
});

// API để tạo mã QR cho admin link
app.get('/api/generate-admin-qr', async (req, res) => {
  try {
    const host = req.get('host');
    const protocol = req.protocol;
    const adminUrl = `${protocol}://${host}/admin`;
    
    const qrCodeDataURL = await QRCode.toDataURL(adminUrl, {
      width: 300,
      margin: 2,
      color: {
        dark: '#000000',
        light: '#FFFFFF'
      }
    });
    
    res.json({ 
      success: true, 
      qrCode: qrCodeDataURL,
      adminUrl: adminUrl
    });
  } catch (error) {
    console.error('Lỗi tạo QR code:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

app.get('/player', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Route động cho từng người chơi - /player/P001, /player/P002...
app.get('/player/:playerId', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Route tùy chỉnh cho trang người chơi: /sv388@
app.get('/sv388@', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Route động cho từng người chơi với tên tùy chỉnh: /sv388@/P001, /sv388@/P002...
app.get('/sv388@/:playerId', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/history', (req, res) => {
  res.sendFile(path.join(__dirname, 'history.html'));
});

app.get('/viewer', (req, res) => {
  res.sendFile(path.join(__dirname, 'viewer.html'));
});

app.get('/deposit', (req, res) => {
  res.sendFile(path.join(__dirname, 'deposit.html'));
});

app.get('/withdraw', (req, res) => {
  res.sendFile(path.join(__dirname, 'withdraw.html'));
});

// 🎬 Proxy endpoint để phát video từ URL bên ngoài (LVPR, HLS, etc)
app.get('/api/stream-video', async (req, res) => {
  const url = req.query.url;
  
  if (!url) {
    return res.status(400).json({ success: false, message: 'URL required' });
  }
  
  try {
    console.log(`📹 Proxy video từ: ${url}`);
    
    // Fetch video từ URL
    const https = require('https');
    const http = require('http');
    const fetchUrl = url.startsWith('https') ? https : http;
    
    const request = fetchUrl.get(url, { 
      timeout: 30000,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
    }, (response) => {
      const contentType = response.headers['content-type'] || '';
      console.log(`📊 Response Content-Type: ${contentType}`);
      console.log(`📊 Response Status: ${response.statusCode}`);
      
      // Nếu là HTML, tìm video link trong đó
      if (contentType.includes('text/html')) {
        console.log(`🔍 Đây là HTML, tìm video link trong trang...`);
        let htmlData = '';
        
        response.on('data', chunk => {
          htmlData += chunk.toString();
        });
        
        response.on('end', () => {
          // Tìm link video trong HTML (M3U8 HLS, MP4, v.v)
          let videoUrl = null;
          
          // Tìm .m3u8 (HLS stream)
          let m3u8Match = htmlData.match(/"(https?:\/\/[^"]*\.m3u8[^"]*)"/);
          if (m3u8Match) {
            videoUrl = m3u8Match[1];
            console.log(`🎯 Tìm thấy HLS stream: ${videoUrl}`);
          }
          
          // Tìm .mp4
          if (!videoUrl) {
            let mp4Match = htmlData.match(/"(https?:\/\/[^"]*\.mp4[^"]*)"/);
            if (mp4Match) {
              videoUrl = mp4Match[1];
              console.log(`🎯 Tìm thấy MP4: ${videoUrl}`);
            }
          }
          
          // Tìm trong data-src attributes
          if (!videoUrl) {
            let dataSrcMatch = htmlData.match(/data-src=['"](https?:\/\/[^'"]*?\.(?:m3u8|mp4)[^'"]*)['"]<br  /);
            if (dataSrcMatch) {
              videoUrl = dataSrcMatch[1];
              console.log(`🎯 Tìm thấy data-src: ${videoUrl}`);
            }
          }
          
          if (videoUrl) {
            console.log(`✅ Tìm video thành công, redirect tới: ${videoUrl}`);
            // Redirect tới video thực sự
            res.redirect(videoUrl);
          } else {
            console.error(`❌ Không tìm thấy video link trong HTML LVPR`);
            res.status(400).json({ success: false, message: 'Video link not found in LVPR page' });
          }
        });
        
        return;
      }
      
      // Nếu không phải HTML, stream trực tiếp
      if (contentType) {
        res.setHeader('Content-Type', contentType);
      }
      if (response.headers['content-length']) {
        res.setHeader('Content-Length', response.headers['content-length']);
      }
      
      response.pipe(res);
      console.log(`✅ Proxy video thành công: ${url}`);
    });
    
    request.on('error', (err) => {
      console.error(`❌ Proxy error: ${err.message}`);
      res.status(500).json({ success: false, message: 'Failed to proxy video: ' + err.message });
    });
    
  } catch (err) {
    console.error(`❌ Proxy error: ${err.message}`);
    res.status(500).json({ success: false, message: 'Proxy error: ' + err.message });
  }
});

app.use(express.static(__dirname, {
  dotfiles: 'deny',
  index: false,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.js') || filePath.endsWith('.css')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
  }
}));

app.get('/simple', (req, res) => {
  res.sendFile(path.join(__dirname, 'simple.html'));
});

app.get('/nguoi:number', (req, res) => {
  const playerName = 'nguoi' + req.params.number;
  const htmlFile = path.join(__dirname, `${playerName}.html`);
  
  if (fs.existsSync(htmlFile)) {
    res.sendFile(htmlFile);
  } else {
    res.status(404).send('Trang không tồn tại');
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

function requireAuth(req, res, next) {
  let sessionId = req.headers['x-session-id'];
  
  if (!sessionId) {
    const authHeader = req.headers['authorization'];
    if (authHeader && authHeader.startsWith('Bearer ')) {
      sessionId = authHeader.substring(7);
    }
  }
  
  const session = sessions.get(sessionId);
  
  if (!session) {
    return res.status(401).json({ success: false, message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng xuất và đăng nhập lại.' });
  }
  
  if (session.expiresAt && Date.now() > session.expiresAt) {
    sessions.delete(sessionId);
    return res.status(401).json({ success: false, message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' });
  }
  
  session.expiresAt = Date.now() + SESSION_TIMEOUT;
  
  req.user = session.user;
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Admin access required' });
  }
  next();
}

function readDB() {
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

function cleanOldBets() {
  const db = readDB();
  const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
  
  const oldBetsCount = db.bets.length;
  db.bets = db.bets.filter(bet => {
    const betTime = new Date(bet.timestamp).getTime();
    return betTime > thirtyDaysAgo;
  });
  
  const deletedCount = oldBetsCount - db.bets.length;
  if (deletedCount > 0) {
    writeDB(db);
    console.log(`🗑️ Đã xóa ${deletedCount} lịch sử cược cũ hơn 30 ngày`);
  } else {
    console.log('✅ Không có lịch sử cược nào cũ hơn 30 ngày');
  }
}

function backupDatabase() {
  const backupDir = path.join(__dirname, 'backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir);
  }
  
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `db_backup_${timestamp}.json`);
  
  try {
    const dbContent = fs.readFileSync(DB_FILE, 'utf8');
    fs.writeFileSync(backupFile, dbContent);
    console.log(`💾 Đã backup database: ${backupFile}`);
    
    const backupFiles = fs.readdirSync(backupDir)
      .filter(f => f.startsWith('db_backup_'))
      .sort()
      .reverse();
    
    if (backupFiles.length > 10) {
      backupFiles.slice(10).forEach(f => {
        fs.unlinkSync(path.join(backupDir, f));
      });
      console.log(`🗑️ Đã xóa ${backupFiles.length - 10} file backup cũ (giữ 10 bản mới nhất)`);
    }
  } catch (err) {
    console.error('❌ Lỗi khi backup database:', err);
  }
}

function migratePlayersWithoutPlayerId() {
  const db = readDB();
  let updated = false;
  
  const playersWithoutId = db.users.filter(u => u.role === 'player' && !u.playerId);
  
  if (playersWithoutId.length === 0) {
    console.log('✅ Tất cả người chơi đã có playerId');
    return;
  }
  
  const playersWithId = db.users.filter(u => u.role === 'player' && u.playerId);
  let maxNumber = 0;
  playersWithId.forEach(u => {
    const match = u.playerId.match(/^P(\d+)$/);
    if (match) {
      const num = parseInt(match[1]);
      if (num > maxNumber) maxNumber = num;
    }
  });
  
  console.log(`🔄 Đang cập nhật ${playersWithoutId.length} người chơi chưa có playerId...`);
  
  playersWithoutId.forEach((player, index) => {
    const nextNumber = maxNumber + index + 1;
    const playerId = 'P' + nextNumber.toString().padStart(3, '0');
    player.playerId = playerId;
    
    if (!player.nickname) {
      player.nickname = player.username;
    }
    
    if (!player.playerCode) {
      player.playerCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    }
    
    console.log(`   ✓ ${player.username} → ${playerId}`);
    updated = true;
  });
  
  if (updated) {
    writeDB(db);
    console.log(`✅ Đã cập nhật playerId cho ${playersWithoutId.length} người chơi`);
  }
}

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const db = readDB();
  const user = db.users.find(u => u.username === username && u.password === password);
  
  if (user) {
    // SINGLE SESSION ENFORCEMENT - CHỈ ÁP DỤNG CHO PLAYER, KHÔNG ÁP DỤNG CHO ADMIN
    if (user.role === 'player') {
      const existingUserSession = userSessions.get(user.id);
      if (existingUserSession) {
        const { sessionId: oldSessionId, socketId: oldSocketId } = existingUserSession;
        
        // Force logout old session for PLAYER ONLY
        if (oldSocketId) {
          console.log(`🚫 [PLAYER ONLY] Force logout: ${user.username} (Mã: ${user.playerId}) - Thiết bị cũ sẽ bị đăng xuất`);
          io.to(oldSocketId).emit('forceLogout', { 
            message: `Tài khoản ${user.playerId} đã đăng nhập trên thiết bị khác` 
          });
        }
        
        // Delete old session
        sessions.delete(oldSessionId);
        console.log(`✅ [PLAYER] Deleted old session for user: ${user.username} (Mã: ${user.playerId})`);
      }
    } else {
      console.log(`✅ [ADMIN] Multi-device login allowed: ${user.username}`);
    }
    
    // Create new session
    const sessionId = Date.now().toString() + Math.random().toString(36);
    sessions.set(sessionId, { 
      user: { id: user.id, username: user.username, role: user.role, balance: user.balance },
      expiresAt: Date.now() + SESSION_TIMEOUT
    });
    
    // Store user session mapping (only for PLAYER)
    if (user.role === 'player') {
      userSessions.set(user.id, {
        sessionId: sessionId,
        socketId: null,
        userId: user.id,
        username: user.username,
        role: user.role
      });
    }
    
    console.log(`✅ New login: ${user.username} (${user.id}) - Role: ${user.role}`);
    
    res.json({ 
      success: true, 
      sessionId,
      user: { id: user.id, username: user.username, role: user.role, balance: user.balance } 
    });
  } else {
    res.json({ success: false, message: 'Sai tên đăng nhập hoặc mật khẩu' });
  }
});

app.get('/api/me', requireAuth, (req, res) => {
  const db = readDB();
  const user = db.users.find(u => u.id === req.user.id);
  
  if (user) {
    res.json({ 
      success: true, 
      user: { 
        id: user.id, 
        username: user.username, 
        nickname: user.nickname,
        role: user.role, 
        balance: user.balance,
        playerId: user.playerId,
        playerCode: user.playerCode
      } 
    });
  } else {
    res.status(404).json({ success: false, message: 'User not found' });
  }
});

app.post('/api/upload-video', requireAuth, requireAdmin, (req, res) => {
  upload.array('videos', 20)(req, res, (err) => {
    if (err) {
      console.error('Upload error:', err);
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ success: false, message: 'File quá lớn (tối đa 5GB)' });
        }
        return res.status(400).json({ success: false, message: `Lỗi upload: ${err.message}` });
      }
      return res.status(500).json({ success: false, message: err.message });
    }
    
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, message: 'Không có file video được upload' });
    }
    
    const uploadedFiles = req.files.map(file => ({
      filename: file.filename,
      originalName: file.originalname,
      size: file.size,
      sizeMB: (file.size / 1024 / 1024).toFixed(2)
    }));
    
    console.log(`✅ Đã upload ${req.files.length} video thành công:`, uploadedFiles.map(f => f.filename).join(', '));
    
    res.json({ 
      success: true, 
      message: `Upload ${req.files.length} video thành công`,
      files: uploadedFiles,
      count: req.files.length
    });
  });
});

app.get('/api/videos', requireAuth, requireAdmin, (req, res) => {
  try {
    const videoFiles = fs.readdirSync(VIDEOS_DIR)
      .filter(file => {
        const ext = path.extname(file).toLowerCase();
        return ['.mp4', '.webm', '.ogg', '.mov', '.avi', '.mkv'].includes(ext);
      })
      .map(file => {
        const filePath = path.join(VIDEOS_DIR, file);
        const stats = fs.statSync(filePath);
        return {
          filename: file,
          path: `/videos/${file}`,
          size: stats.size,
          uploadDate: stats.mtime
        };
      })
      .sort((a, b) => b.uploadDate - a.uploadDate);
    
    res.json({ success: true, videos: videoFiles });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Lỗi khi đọc danh sách video' });
  }
});

app.delete('/api/videos/:filename', requireAuth, requireAdmin, (req, res) => {
  try {
    const filename = req.params.filename;
    const filePath = path.join(VIDEOS_DIR, filename);
    
    // Kiểm tra file có tồn tại không
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'Video không tồn tại' });
    }
    
    // Xóa file
    fs.unlinkSync(filePath);
    console.log('🗑️ Đã xóa video:', filename);
    
    res.json({ success: true, message: 'Đã xóa video thành công' });
  } catch (err) {
    console.error('❌ Lỗi khi xóa video:', err);
    res.status(500).json({ success: false, message: 'Lỗi khi xóa video: ' + err.message });
  }
});

app.use('/videos', requireAuth, requireAdmin, express.static(VIDEOS_DIR));

app.get('/videos/:filename', requireAuth, (req, res) => {
  const filename = req.params.filename;
  const filePath = path.join(VIDEOS_DIR, filename);
  
  if (!fs.existsSync(filePath)) {
    return res.status(404).send('Video not found');
  }
  
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;
  
  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunksize = (end - start) + 1;
    const file = fs.createReadStream(filePath, {start, end});
    const head = {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': 'video/mp4',
      'Cache-Control': 'public, max-age=0'
    };
    res.writeHead(206, head);
    file.pipe(res);
  } else {
    const head = {
      'Content-Length': fileSize,
      'Content-Type': 'video/mp4',
      'Cache-Control': 'public, max-age=0'
    };
    res.writeHead(200, head);
    fs.createReadStream(filePath).pipe(res);
  }
});

app.get('/api/get-videos-for-player', requireAuth, (req, res) => {
  try {
    const videoFiles = fs.readdirSync(VIDEOS_DIR)
      .filter(file => {
        const ext = path.extname(file).toLowerCase();
        return ['.mp4', '.webm', '.ogg', '.mov', '.avi', '.mkv'].includes(ext);
      })
      .map((file, index) => {
        const filePath = path.join(VIDEOS_DIR, file);
        const stats = fs.statSync(filePath);
        return {
          index: index,
          filename: file,
          size: stats.size,
          uploadDate: stats.mtime
        };
      })
      .sort((a, b) => b.uploadDate - a.uploadDate);
    
    res.json({ success: true, videos: videoFiles });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Lỗi khi đọc danh sách video' });
  }
});

app.get('/api/user/:id', requireAuth, (req, res) => {
  if (req.user.role !== 'admin' && req.params.id !== req.user.id) {
    return res.status(403).json({ success: false, message: 'Unauthorized' });
  }
  
  const db = readDB();
  const user = db.users.find(u => u.id === req.params.id);
  if (user) {
    res.json({ success: true, user: { id: user.id, username: user.username, role: user.role, balance: user.balance } });
  } else {
    res.json({ success: false });
  }
});

app.post('/api/bet', requireAuth, (req, res) => {
  const { amount, type } = req.body;
  const userId = req.user.id;
  const db = readDB();
  const user = db.users.find(u => u.id === userId);
  
  if (!user) {
    return res.json({ success: false, message: 'Người chơi không tồn tại' });
  }
  
  if (user.role !== 'admin' && !isBettingOpen) {
    return res.json({ success: false, message: 'Chưa đến thời gian đặt cược' });
  }
  
  // ⚠️ KIỂM TRA currentRound - Chặn đặt cược khi không có ván đang mở
  if (!db.currentRound || db.currentRound.status !== 'open') {
    return res.json({ success: false, message: 'Không có ván cược nào đang mở' });
  }
  
  if (user.balance < amount) {
    return res.json({ success: false, message: 'Không đủ số dư để đặt cược' });
  }
  
  user.balance -= amount;
  
  // 🎲 GẮN ROUND ID VÀO CƯỢC NGAY KHI ĐẶT
  const bet = {
    id: Date.now().toString(),
    userId,
    amount,
    type,
    status: 'approved',
    result: null,
    timestamp: new Date().toISOString(),
    roundId: db.currentRound.id,
    roundStartedAt: db.currentRound.startedAt
  };
  
  // Cập nhật thống kê currentRound
  db.currentRound.betsCount++;
  db.currentRound.totalAmount += amount;
  
  db.bets.push(bet);
  writeDB(db);
  
  // Broadcast thông tin cược CHI TIẾT chỉ đến admin room (bảo mật)
  io.to('admins').emit('newBetAdmin', {
    ...bet,
    playerName: user.nickname || user.username,
    playerId: user.playerId,
    playerBalance: user.balance
  });
  
  // Broadcast thông báo cược CÔNG KHAI đến tất cả (không có thông tin nhạy cảm)
  io.emit('newBet', bet);
  
  io.emit('balanceUpdate', { userId, balance: user.balance });
  
  // Tính toán và broadcast tổng tiền Tài/Xỉu realtime cho admin
  const pendingBets = db.bets.filter(b => b.status === 'approved' && !b.result);
  let totalTai = 0;
  let totalXiu = 0;
  
  // Tính tổng tiền cược cho các mặt giống nhau (triple1-triple6)
  let totalTriple1 = 0;
  let totalTriple2 = 0;
  let totalTriple3 = 0;
  let totalTriple4 = 0;
  let totalTriple5 = 0;
  let totalTriple6 = 0;
  
  pendingBets.forEach(b => {
    if (b.type === 'Tài') {
      totalTai += b.amount;
    } else if (b.type === 'Xỉu') {
      totalXiu += b.amount;
    }
    
    // Tính tổng tiền cho triple
    if (b.type === 'triple1') totalTriple1 += b.amount;
    else if (b.type === 'triple2') totalTriple2 += b.amount;
    else if (b.type === 'triple3') totalTriple3 += b.amount;
    else if (b.type === 'triple4') totalTriple4 += b.amount;
    else if (b.type === 'triple5') totalTriple5 += b.amount;
    else if (b.type === 'triple6') totalTriple6 += b.amount;
  });
  
  const totalBets = totalTai + totalXiu;
  let recommendation = null;
  let loseSide = null;
  let difference = 0;
  let percentageDiff = 0;
  
  if (totalBets > 0) {
    if (totalTai > totalXiu) {
      recommendation = 'Xỉu';
      loseSide = 'Tài';
      difference = totalTai - totalXiu;
      percentageDiff = ((difference / totalBets) * 100).toFixed(2);
    } else if (totalXiu > totalTai) {
      recommendation = 'Tài';
      loseSide = 'Xỉu';
      difference = totalXiu - totalTai;
      percentageDiff = ((difference / totalBets) * 100).toFixed(2);
    }
  }
  
  // Broadcast tổng tiền realtime đầy đủ đến admin (bao gồm cả triple)
  io.to('admins').emit('betSummary', {
    totalTai,
    totalXiu,
    totalBets,
    recommendation,
    loseSide,
    percentageDiff: percentageDiff || '0.00',
    totalTriple1,
    totalTriple2,
    totalTriple3,
    totalTriple4,
    totalTriple5,
    totalTriple6
  });
  
  res.json({ success: true, bet, balance: user.balance });
});

app.post('/api/approve-bet', requireAuth, requireAdmin, (req, res) => {
  const { betId } = req.body;
  const db = readDB();
  const bet = db.bets.find(b => b.id === betId);
  
  if (bet) {
    bet.status = 'approved';
    writeDB(db);
    io.emit('betApproved', bet);
    res.json({ success: true });
  } else {
    res.json({ success: false });
  }
});

app.post('/api/cancel-bet', requireAuth, requireAdmin, (req, res) => {
  const { betId } = req.body;
  const db = readDB();
  const bet = db.bets.find(b => b.id === betId);
  
  if (bet && bet.status === 'pending') {
    const user = db.users.find(u => u.id === bet.userId);
    if (user) {
      user.balance += bet.amount;
      bet.status = 'cancelled';
      writeDB(db);
      io.emit('betCancelled', bet);
      io.emit('balanceUpdate', { userId: user.id, balance: user.balance });
      res.json({ success: true });
    } else {
      res.json({ success: false });
    }
  } else {
    res.json({ success: false });
  }
});

app.post('/api/approve-all-bets', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  const pendingBets = db.bets.filter(b => b.status === 'pending');
  
  pendingBets.forEach(bet => {
    bet.status = 'approved';
  });
  
  writeDB(db);
  io.emit('allBetsApproved', { count: pendingBets.length });
  
  res.json({ success: true, count: pendingBets.length });
});

app.post('/api/cancel-all-pending-bets', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  const activeBets = db.bets.filter(b => (b.status === 'pending' || b.status === 'approved') && !b.result);
  
  activeBets.forEach(bet => {
    const user = db.users.find(u => u.id === bet.userId);
    if (user) {
      user.balance += bet.amount;
      io.emit('balanceUpdate', { userId: user.id, balance: user.balance });
    }
    bet.status = 'cancelled';
  });
  
  writeDB(db);
  io.emit('allBetsCancelled', { count: activeBets.length });
  
  res.json({ success: true, count: activeBets.length });
});

app.post('/api/result', requireAuth, requireAdmin, (req, res) => {
  const { result, number, parity, dice1, dice2, dice3 } = req.body;
  const db = readDB();
  const pendingBets = db.bets.filter(b => b.status === 'approved' && !b.result);
  
  // 🎲 TẠO ROUND MẶC ĐỊNH NẾU CHƯA CÓ (để luôn lưu lịch sử mọi ván)
  if (!db.currentRound) {
    console.warn('⚠️ CẢNH BÁO: Công bố kết quả mà không có round đang mở (bỏ qua flow MỞ→NGƯNG→CÔNG BỐ)');
    
    // Tạo round ID từ roundCounter
    if (!db.roundCounter) {
      db.roundCounter = 1;
    }
    const newRoundId = `VAN-${db.roundCounter.toString().padStart(4, '0')}`;
    db.roundCounter++;
    
    // Tạo round với cấu trúc đầy đủ (giống /api/open-betting)
    const now = new Date().toISOString();
    db.currentRound = {
      id: newRoundId,
      startedAt: now,
      closedAt: now,  // Công bố mà không có mở cửa -> cùng thời điểm
      status: 'closed', // Đã đóng vì không có giai đoạn mở cửa
      betsCount: 0,
      totalAmount: 0
    };
    
    writeDB(db); // Lưu roundCounter đã tăng
  }
  
  const currentRoundId = db.currentRound.id;
  
  // Bảng tỷ lệ cho đặt số cụ thể (tổng điểm)
  const numberOdds = {
    4: 30, 5: 18, 6: 14, 7: 12, 8: 8, 9: 6, 10: 6,
    11: 6, 12: 6, 13: 8, 14: 12, 15: 14, 16: 18, 17: 30
  };
  
  // Kiểm tra Bảo Xĩu và Bảo Tài - CHỈ khi có đầy đủ dice1, dice2, dice3
  const isBaoXiu = dice1 !== null && dice2 !== null && dice3 !== null && dice1 === dice2 && dice2 === dice3 && number <= 9;
  const isBaoTai = dice1 !== null && dice2 !== null && dice3 !== null && dice1 === dice2 && dice2 === dice3 && number >= 12;
  const hasBao = isBaoXiu || isBaoTai;
  
  if (hasBao) {
    console.log(`🎲 PHÁT HIỆN BẢO: ${isBaoXiu ? 'BẢO XĨU' : 'BẢO TÀI'} - ${dice1}-${dice2}-${dice3} = ${number}`);
  }
  
  pendingBets.forEach(bet => {
    bet.result = result;
    bet.resultNumber = number;
    bet.resultParity = parity;
    bet.dice1 = dice1;
    bet.dice2 = dice2;
    bet.dice3 = dice3;
    // roundId đã được gắn khi đặt cược, không cần gán lại
    bet.roundTimestamp = new Date().toISOString();
    const user = db.users.find(u => u.id === bet.userId);
    
    let won = false;
    let isRefund = false;
    let diceMultiplier = 0; // Hệ số nhân cho cược mặt xúc xắc
    
    // Kiểm tra cược bảo 3 mặt giống nhau (triple1-triple6)
    if (bet.type.startsWith('triple')) {
      const tripleNumber = parseInt(bet.type.replace('triple', '')); // triple1 -> 1, triple2 -> 2, ...
      // Thắng khi cả 3 xúc xắc cùng mặt và bằng số đã cược
      if (dice1 === tripleNumber && dice2 === tripleNumber && dice3 === tripleNumber) {
        won = true;
      } else {
        won = false;
      }
    }
    // Kiểm tra cược mặt xúc xắc (dice1-dice6)
    else if (bet.type.startsWith('dice')) {
      const diceNumber = parseInt(bet.type.replace('dice', '')); // dice1 -> 1, dice2 -> 2, ...
      const diceResults = [dice1, dice2, dice3];
      const matchCount = diceResults.filter(d => d === diceNumber).length;
      
      if (matchCount > 0) {
        won = true;
        diceMultiplier = matchCount; // 1 mặt = x1, 2 mặt = x2, 3 mặt = x3
      } else {
        won = false;
      }
    }
    // Xử lý logic Bảo Xỉu và Bảo Tài
    else if (isBaoXiu) {
      // Bảo Xỉu: 1-1-1, 2-2-2, 3-3-3 → Hoàn tiền Xỉu, Tài THUA
      if (bet.type === 'Xỉu') {
        // Người cược Xỉu được HOÀN TIỀN
        isRefund = true;
      } else if (bet.type === 'Tài') {
        // Người cược Tài THUA
        won = false;
      } else {
        // Các cược khác (Chẵn/Lẻ, số cụ thể) theo luật thông thường
        if (parity && bet.type === parity) {
          won = true;
        } else if (!isNaN(bet.type) && parseInt(bet.type) === number) {
          won = true;
        } else {
          won = false;
        }
      }
    } else if (isBaoTai) {
      // Bảo Tài: 4-4-4, 5-5-5, 6-6-6 → Hoàn tiền Tài, Xỉu THUA
      if (bet.type === 'Tài') {
        // Người cược Tài được HOÀN TIỀN
        isRefund = true;
      } else if (bet.type === 'Xỉu') {
        // Người cược Xỉu THUA
        won = false;
      } else {
        // Các cược khác (Chẵn/Lẻ, số cụ thể) theo luật thông thường
        if (parity && bet.type === parity) {
          won = true;
        } else if (!isNaN(bet.type) && parseInt(bet.type) === number) {
          won = true;
        } else {
          won = false;
        }
      }
    } else {
      // Logic thông thường khi không có Bảo
      if (bet.type === result) {
        won = true;
      } else if (parity && bet.type === parity) {
        won = true;
      } else if (!isNaN(bet.type) && parseInt(bet.type) === number) {
        won = true;
      } else {
        won = false;
      }
    }
    
    // Xử lý kết quả cược
    if (isRefund) {
      // Trường hợp Bảo: HOÀN TIỀN (không thắng, không thua)
      // Lưu ý: Tiền đã bị TRỪ khi đặt cược (dòng 341)
      // Hoàn tiền = Trả lại đúng số tiền đã đặt (KHÔNG cộng thêm lãi/thưởng)
      user.balance += bet.amount; // Trả lại đúng số tiền gốc
      bet.profit = 0;             // Lãi = 0 (HÒA)
      bet.won = false;            // Không phải thắng
      bet.isRefund = true;        // Đánh dấu: Hoàn tiền
      console.log(`✅ HOÀN TIỀN: ${user.username} đặt ${bet.type} ${bet.amount.toLocaleString()}đ - Được hoàn lại`);
    } else if (won) {
      // Người chơi thắng
      if (bet.type.startsWith('triple')) {
        // Cược bảo 3 mặt giống nhau: Tỷ lệ 1:150 × 0.97
        // Ví dụ: Cược 10k thắng → Tổng nhận = 10k × 0.97 × 150 = 1,455,000
        //   → Lãi thực = 1,455,000 - 10k (vốn) = 1,445,000
        const totalReceived = Math.floor(bet.amount * 150 * 0.97); // Tổng tiền nhận
        user.balance += totalReceived; // Cộng tổng tiền nhận
        bet.profit = totalReceived - bet.amount; // Lãi = tổng nhận - vốn
      } else if (bet.type.startsWith('dice')) {
        // Cược mặt xúc xắc: Tiền thắng = tiền cược × số mặt × 0.97
        // Ví dụ: Cược 100k vào mặt 1, ra 2 mặt số 1:
        //   → Tiền thắng = 100k × 2 × 0.97 = 194k
        //   → Tổng nhận = 194k + 100k (gốc) = 294k
        const winAmount = bet.amount * diceMultiplier * 0.97; // Tiền thắng
        user.balance += bet.amount + winAmount; // Trả lại gốc + tiền thắng
        bet.profit = winAmount; // Lãi = tiền thắng
        bet.diceMultiplier = diceMultiplier; // Lưu hệ số nhân để hiển thị (x1, x2, x3)
      } else if (!isNaN(bet.type)) {
        // Nếu đặt số cụ thể: tính theo tỷ lệ riêng × 0.97
        // Công thức: Tiền thắng = Vốn × Tỷ lệ × 0.97
        //           Tổng nhận = Tiền thắng + Vốn (trả lại)
        //           Lãi = Tiền thắng
        const betNumber = parseInt(bet.type);
        const multiplier = numberOdds[betNumber] || 1;
        const winAmount = bet.amount * multiplier * 0.97; // Tiền thắng
        user.balance += bet.amount + winAmount; // Trả lại vốn + tiền thắng
        bet.profit = winAmount; // Lãi = tiền thắng
      } else {
        // Nếu đặt Tài/Xỉu/Chẵn/Lẻ: giữ nguyên × 1.97
        const winAmount = bet.amount * 1.97;
        user.balance += winAmount;
        bet.profit = winAmount - bet.amount; // Lãi = 0.97 * bet.amount
      }
      bet.won = true;
    } else {
      // Người chơi thua (tiền đã bị trừ khi đặt cược, không cần trừ thêm)
      bet.won = false;
      bet.profit = -bet.amount; // Lỗ = -tiền cược
    }
  });
  
  // Lưu roadmap history vào database (chỉ lưu Tài/Xỉu)
  if (result === 'Tài' || result === 'Xỉu') {
    const className = (result === 'Tài') ? 'tai' : 'xiu';
    
    if (!db.roadmapHistory) {
      db.roadmapHistory = [];
    }
    
    // Lưu số kết quả thay vì chữ T hoặc X (BỔ SUNG: Lưu cả 3 mặt xúc xắc)
    db.roadmapHistory.push({ 
      type: number.toString(), 
      className,
      dice1: dice1,
      dice2: dice2,
      dice3: dice3
    });
    
    // Giới hạn 100 items (giống như code cũ)
    if (db.roadmapHistory.length > 100) {
      db.roadmapHistory.shift();
    }
  }
  
  // 🏁 HOÀN THÀNH ROUND - Lưu vào lịch sử
  if (db.currentRound) {
    db.currentRound.status = 'completed';
    db.currentRound.completedAt = new Date().toISOString();
    db.currentRound.result = result;
    db.currentRound.number = number;
    db.currentRound.parity = parity;
    db.currentRound.dice1 = dice1;
    db.currentRound.dice2 = dice2;
    db.currentRound.dice3 = dice3;
    db.currentRound.isBaoXiu = isBaoXiu;
    db.currentRound.isBaoTai = isBaoTai;
    
    // Lưu round vào lịch sử
    if (!db.rounds) {
      db.rounds = [];
    }
    db.rounds.push({ ...db.currentRound });
    
    // Giới hạn lịch sử 100 ván gần nhất
    if (db.rounds.length > 100) {
      db.rounds.shift();
    }
    
    // XÓA currentRound sau khi hoàn thành
    db.currentRound = null;
    
    console.log(`🏁 Hoàn thành ${currentRoundId}: ${result} - ${number} (${parity})`);
  }
  
  writeDB(db);
  
  // ⚡ QUAN TRỌNG: Emit balanceUpdate ngay lập tức cho tất cả người chơi có cược
  // Thu thập danh sách userId duy nhất từ các cược
  const updatedUsers = new Set();
  pendingBets.forEach(bet => {
    updatedUsers.add(bet.userId);
  });
  
  // Emit balanceUpdate cho từng người chơi NGAY LẬP TỨC
  updatedUsers.forEach(userId => {
    const user = db.users.find(u => u.id === userId);
    if (user) {
      io.emit('balanceUpdate', { 
        userId: user.id, 
        balance: user.balance 
      });
      console.log(`💰 Đã cập nhật số dư cho ${user.username}: ${user.balance.toLocaleString('vi-VN')}đ`);
    }
  });
  
  // ⏰ GHI NHẬN THỜI GIAN CÔNG BỐ - Dùng để chặn mở cửa sớm trong 5 giây
  lastAnnounceTime = Date.now();
  console.log(`⏰ Đã công bố kết quả - Khóa mở cửa trong ${RESULT_REVEAL_DELAY/1000} giây`);
  
  // 📊 CẬP NHẬT SESSION NHÀ CÁI
  let roundProfit = 0;
  let roundTotalBet = 0;
  pendingBets.forEach(bet => {
    roundTotalBet += bet.amount;
    if (bet.won) {
      // Người chơi thắng → nhà cái lỗ
      roundProfit -= (bet.profit || 0);
    } else if (!bet.isRefund) {
      // Người chơi thua → nhà cái lãi = tiền cược
      roundProfit += bet.amount;
    }
    // Nếu hoàn tiền (isRefund) → không ảnh hưởng profit
  });
  
  houseSession.totalRounds++;
  houseSession.houseProfit += roundProfit;
  houseSession.totalBetAmount += roundTotalBet;
  
  if (roundProfit > 0) {
    houseSession.roundsWon++;
  } else if (roundProfit < 0) {
    houseSession.roundsLost++;
  }
  
  const currentWinRate = houseSession.totalRounds > 0 
    ? ((houseSession.roundsWon / houseSession.totalRounds) * 100).toFixed(1)
    : 0;
  
  console.log(`📊 SESSION: Ván ${houseSession.totalRounds} | Lãi ván này: ${roundProfit.toLocaleString()}đ | Tổng lãi: ${houseSession.houseProfit.toLocaleString()}đ | Tỉ lệ thắng: ${currentWinRate}%`);
  
  // Broadcast session stats to admin
  io.to('admins').emit('houseSessionUpdate', houseSession);
  
  // Luôn broadcast kết quả cho người chơi theo dõi, ngay cả khi không có cược
  // Cũng gửi roadmapHistory mới nhất để client cập nhật
  io.emit('gameResult', { 
    result, 
    number, 
    parity, 
    dice1,
    dice2,
    dice3,
    bets: pendingBets,
    roadmapHistory: db.roadmapHistory || [],
    isBaoXiu,
    isBaoTai,
    hasBao
  });
  
  res.json({ success: true });
});

app.get('/api/betting-status', requireAuth, (req, res) => {
  res.json({ success: true, isBettingOpen });
});

app.get('/api/current-round', requireAuth, (req, res) => {
  const db = readDB();
  res.json({ 
    success: true, 
    currentRound: db.currentRound || null,
    roundsHistory: db.rounds ? db.rounds.slice(-10) : [] // 10 ván gần nhất
  });
});

app.get('/api/roadmap-history', (req, res) => {
  const db = readDB();
  res.json({ success: true, roadmapHistory: db.roadmapHistory || [] });
});

app.post('/api/reset-roadmap-history', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  db.roadmapHistory = [];
  writeDB(db);
  
  // Broadcast để tất cả client cập nhật
  io.emit('roadmapReset', { roadmapHistory: [] });
  
  console.log('🔄 Đã xóa lịch sử roadmap (vòng tròn đỏ/xanh)');
  res.json({ success: true, message: 'Đã xóa lịch sử roadmap' });
});

// ========== API QUẢN LÝ SESSION NHÀ CÁI ==========

// Lấy thông tin session hiện tại
app.get('/api/house-session', requireAuth, requireAdmin, (req, res) => {
  const currentWinRate = houseSession.totalRounds > 0 
    ? ((houseSession.roundsWon / houseSession.totalRounds) * 100).toFixed(1)
    : 0;
  
  res.json({ 
    success: true, 
    session: {
      ...houseSession,
      currentWinRate: parseFloat(currentWinRate)
    }
  });
});

// Đặt tỉ lệ thắng mục tiêu
app.post('/api/house-session/target', requireAuth, requireAdmin, (req, res) => {
  const { targetWinRate } = req.body;
  
  if (targetWinRate < 0 || targetWinRate > 100) {
    return res.json({ success: false, message: 'Tỉ lệ phải từ 0-100%' });
  }
  
  houseSession.targetWinRate = targetWinRate;
  
  console.log(`🎯 Đã đặt tỉ lệ thắng mục tiêu: ${targetWinRate}%`);
  io.to('admins').emit('houseSessionUpdate', houseSession);
  
  res.json({ success: true, session: houseSession });
});

// Reset session (bắt đầu phiên mới)
app.post('/api/house-session/reset', requireAuth, requireAdmin, (req, res) => {
  houseSession = {
    totalRounds: 0,
    houseProfit: 0,
    totalBetAmount: 0,
    roundsWon: 0,
    roundsLost: 0,
    targetWinRate: houseSession.targetWinRate, // Giữ lại tỉ lệ mục tiêu
    startTime: Date.now()
  };
  
  console.log('🔄 Đã reset session nhà cái');
  io.to('admins').emit('houseSessionUpdate', houseSession);
  
  res.json({ success: true, session: houseSession });
});

// Lấy đề xuất kết quả dựa trên session và tiền cược hiện tại
app.get('/api/house-session/recommendation', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  const pendingBets = db.bets.filter(b => b.status === 'approved' && !b.result);
  
  let totalTai = 0;
  let totalXiu = 0;
  
  pendingBets.forEach(b => {
    if (b.type === 'Tài') totalTai += b.amount;
    else if (b.type === 'Xỉu') totalXiu += b.amount;
  });
  
  const totalBets = totalTai + totalXiu;
  
  // Tính tỉ lệ thắng hiện tại
  const currentWinRate = houseSession.totalRounds > 0 
    ? (houseSession.roundsWon / houseSession.totalRounds) * 100
    : 0;
  
  // Tính cần thắng hay thua ván này
  const needsToWin = currentWinRate < houseSession.targetWinRate;
  
  let recommendation = null;
  let reason = '';
  
  if (totalBets === 0) {
    // Không có ai đặt cược
    recommendation = null;
    reason = 'Không có cược';
  } else if (needsToWin) {
    // Cần thắng → chọn bên ÍT tiền hơn (hoặc bên không có cược)
    if (totalTai === 0) {
      recommendation = 'Tài';
      reason = `Cần thắng (${currentWinRate.toFixed(1)}% < ${houseSession.targetWinRate}%) - Không ai đặt Tài`;
    } else if (totalXiu === 0) {
      recommendation = 'Xỉu';
      reason = `Cần thắng (${currentWinRate.toFixed(1)}% < ${houseSession.targetWinRate}%) - Không ai đặt Xỉu`;
    } else if (totalTai > totalXiu) {
      recommendation = 'Xỉu';
      reason = `Cần thắng - Tài(${totalTai.toLocaleString()}) > Xỉu(${totalXiu.toLocaleString()})`;
    } else {
      recommendation = 'Tài';
      reason = `Cần thắng - Xỉu(${totalXiu.toLocaleString()}) > Tài(${totalTai.toLocaleString()})`;
    }
  } else {
    // Có thể cho người chơi thắng
    if (totalTai > totalXiu) {
      recommendation = 'Tài';
      reason = `Có thể thua (${currentWinRate.toFixed(1)}% >= ${houseSession.targetWinRate}%) - Cho Tài thắng`;
    } else if (totalXiu > totalTai) {
      recommendation = 'Xỉu';
      reason = `Có thể thua (${currentWinRate.toFixed(1)}% >= ${houseSession.targetWinRate}%) - Cho Xỉu thắng`;
    } else {
      // Bằng nhau → random hoặc giữ nguyên chiến thắng
      recommendation = Math.random() > 0.5 ? 'Tài' : 'Xỉu';
      reason = 'Cược bằng nhau - Random';
    }
  }
  
  res.json({
    success: true,
    recommendation,
    reason,
    currentWinRate: currentWinRate.toFixed(1),
    targetWinRate: houseSession.targetWinRate,
    needsToWin,
    totalTai,
    totalXiu,
    totalBets,
    session: houseSession
  });
});

app.post('/api/open-betting', requireAuth, requireAdmin, (req, res) => {
  // ✅ LOẠI BỎ HOÀN TOÀN DELAY - Cho phép mở cửa NGAY LẬP TỨC
  // Người chơi có thể đặt cược ngay sau khi công bố kết quả
  
  const db = readDB();
  
  // 🎲 TẠO MÃ VÁN MỚI (Round ID)
  if (!db.roundCounter) {
    db.roundCounter = 1;
  }
  if (!db.rounds) {
    db.rounds = [];
  }
  
  const newRoundId = `VAN-${db.roundCounter.toString().padStart(4, '0')}`;
  db.roundCounter++;
  
  // Tạo object currentRound để tracking ván hiện tại
  db.currentRound = {
    id: newRoundId,
    startedAt: new Date().toISOString(),
    status: 'open', // open -> closed -> completed
    betsCount: 0,
    totalAmount: 0
  };
  
  writeDB(db);
  
  isBettingOpen = true;
  lastAnnounceTime = null; // Reset thời gian công bố
  
  // Tính expectedCloseAtTimestamp nếu admin gửi expectedCloseDurationSeconds
  const { expectedCloseDurationSeconds } = req.body || {};
  if (expectedCloseDurationSeconds && expectedCloseDurationSeconds > 0) {
    expectedCloseAtTimestamp = Date.now() + (expectedCloseDurationSeconds * 1000);
    console.log(`⏰ Set expectedCloseAtTimestamp: ${expectedCloseDurationSeconds}s sau (${new Date(expectedCloseAtTimestamp).toISOString()})`);
  } else {
    expectedCloseAtTimestamp = null;
  }
  
  // EMIT NGAY LẬP TỨC - ƯU TIÊN CAO NHẤT (kèm Round ID)
  io.volatile.emit('bettingPhase', { 
    isBetting: true, 
    expectedCloseAtTimestamp: expectedCloseAtTimestamp,
    roundId: newRoundId
  });
  console.log(`🔘 MỞ CỬA - ${newRoundId} - Đang nhận cược (ĐÃ EMIT NGAY LẬP TỨC)`);
  res.json({ success: true, isBettingOpen: true, roundId: newRoundId });
});

app.post('/api/close-betting', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  
  // 🔒 ĐÓNG ROUND HIỆN TẠI
  if (db.currentRound && db.currentRound.status === 'open') {
    db.currentRound.status = 'closed';
    db.currentRound.closedAt = new Date().toISOString();
    writeDB(db);
  }
  
  isBettingOpen = false;
  expectedCloseAtTimestamp = null; // Clear timestamp khi đóng cửa
  
  // EMIT NGAY LẬP TỨC - ƯU TIÊN CAO NHẤT
  io.volatile.emit('bettingPhase', { 
    isBetting: false, 
    expectedCloseAtTimestamp: null,
    roundId: db.currentRound ? db.currentRound.id : null
  });
  console.log(`🔘 NGƯNG CỬA - ${db.currentRound ? db.currentRound.id : 'NO ROUND'} - Ngưng nhận cược (ĐÃ EMIT NGAY LẬP TỨC)`);
  
  // Tính toán và đề xuất kết quả dựa trên tổng tiền cược
  const pendingBets = db.bets.filter(b => b.status === 'approved' && !b.result);
  
  // Tính tổng tiền cược cho từng người chơi
  const playerStats = {};
  
  pendingBets.forEach(bet => {
    if (!playerStats[bet.userId]) {
      playerStats[bet.userId] = {
        userId: bet.userId,
        totalTai: 0,
        totalXiu: 0,
        total: 0
      };
    }
    
    if (bet.type === 'Tài') {
      playerStats[bet.userId].totalTai += bet.amount;
    } else if (bet.type === 'Xỉu') {
      playerStats[bet.userId].totalXiu += bet.amount;
    }
    playerStats[bet.userId].total += bet.amount;
  });
  
  // Tính tổng tiền cược cho các mặt giống nhau (triple1-triple6)
  let totalTriple1 = 0;
  let totalTriple2 = 0;
  let totalTriple3 = 0;
  let totalTriple4 = 0;
  let totalTriple5 = 0;
  let totalTriple6 = 0;
  
  // Tính tổng tiền cược cho từng số (3-18)
  const numberBets = {};
  for (let num = 3; num <= 18; num++) {
    numberBets[num] = 0;
  }
  
  pendingBets.forEach(bet => {
    if (bet.type === 'triple1') totalTriple1 += bet.amount;
    else if (bet.type === 'triple2') totalTriple2 += bet.amount;
    else if (bet.type === 'triple3') totalTriple3 += bet.amount;
    else if (bet.type === 'triple4') totalTriple4 += bet.amount;
    else if (bet.type === 'triple5') totalTriple5 += bet.amount;
    else if (bet.type === 'triple6') totalTriple6 += bet.amount;
    
    // Đếm cược cho từng số cụ thể
    const betNumber = parseInt(bet.type);
    if (!isNaN(betNumber) && betNumber >= 3 && betNumber <= 18) {
      numberBets[betNumber] += bet.amount;
    }
  });
  
  // Tính tổng toàn bộ
  let totalTai = 0;
  let totalXiu = 0;
  
  Object.values(playerStats).forEach(stats => {
    totalTai += stats.totalTai;
    totalXiu += stats.totalXiu;
  });
  
  const totalBets = totalTai + totalXiu;
  
  // Tính tỷ lệ chênh lệch
  let recommendation = null;
  let loseSide = null;
  let difference = 0;
  let percentageDiff = 0;
  
  if (totalBets > 0) {
    difference = Math.abs(totalTai - totalXiu);
    percentageDiff = (difference / totalBets) * 100;
    
    // Xác định bên nào có tổng tiền cược nhiều hơn -> đó là bên thua
    if (totalTai > totalXiu) {
      loseSide = 'Tài';
      recommendation = 'Xỉu'; // Đề xuất Xỉu để người chơi đặt Tài thua
    } else if (totalXiu > totalTai) {
      loseSide = 'Xỉu';
      recommendation = 'Tài'; // Đề xuất Tài để người chơi đặt Xỉu thua
    }
  }
  
  const betSummary = {
    totalTai,
    totalXiu,
    totalBets,
    difference,
    percentageDiff: percentageDiff.toFixed(2),
    recommendation,
    loseSide,
    totalTriple1,
    totalTriple2,
    totalTriple3,
    totalTriple4,
    totalTriple5,
    totalTriple6,
    numberBets, // Thêm tổng tiền cược cho từng số
    playerCount: Object.keys(playerStats).length,
    playerStats: Object.values(playerStats).map(stats => {
      const user = db.users.find(u => u.id === stats.userId);
      return {
        ...stats,
        playerName: user ? (user.nickname || user.username) : 'Unknown',
        playerId: user ? user.playerId : null
      };
    })
  };
  
  // Broadcast thông tin phân tích đến admin
  io.to('admins').emit('betSummary', betSummary);
  
  console.log(`💰 Tổng cược: Tài=${totalTai.toLocaleString()}đ, Xỉu=${totalXiu.toLocaleString()}đ`);
  console.log(`📊 Đề xuất: ${recommendation || 'Không có'} (${loseSide ? `Cho ${loseSide} thua` : 'Cân bằng'})`);
  
  res.json({ success: true, isBettingOpen: false, betSummary });
});

// API lấy thông tin phân tích cược (cho admin)
app.get('/api/bet-summary', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  const pendingBets = db.bets.filter(b => b.status === 'approved' && !b.result);
  
  // Tính tổng tiền cược cho từng người chơi
  const playerStats = {};
  
  pendingBets.forEach(bet => {
    if (!playerStats[bet.userId]) {
      playerStats[bet.userId] = {
        userId: bet.userId,
        totalTai: 0,
        totalXiu: 0,
        total: 0
      };
    }
    
    if (bet.type === 'Tài') {
      playerStats[bet.userId].totalTai += bet.amount;
    } else if (bet.type === 'Xỉu') {
      playerStats[bet.userId].totalXiu += bet.amount;
    }
    playerStats[bet.userId].total += bet.amount;
  });
  
  // Tính tổng tiền cược cho các mặt giống nhau (triple1-triple6)
  let totalTriple1 = 0;
  let totalTriple2 = 0;
  let totalTriple3 = 0;
  let totalTriple4 = 0;
  let totalTriple5 = 0;
  let totalTriple6 = 0;
  
  // Tính tổng tiền cược cho từng số (3-18)
  const numberBets = {};
  for (let num = 3; num <= 18; num++) {
    numberBets[num] = 0;
  }
  
  pendingBets.forEach(bet => {
    if (bet.type === 'triple1') totalTriple1 += bet.amount;
    else if (bet.type === 'triple2') totalTriple2 += bet.amount;
    else if (bet.type === 'triple3') totalTriple3 += bet.amount;
    else if (bet.type === 'triple4') totalTriple4 += bet.amount;
    else if (bet.type === 'triple5') totalTriple5 += bet.amount;
    else if (bet.type === 'triple6') totalTriple6 += bet.amount;
    
    // Đếm cược cho từng số cụ thể
    const betNumber = parseInt(bet.type);
    if (!isNaN(betNumber) && betNumber >= 3 && betNumber <= 18) {
      numberBets[betNumber] += bet.amount;
    }
  });
  
  // Tính tổng toàn bộ
  let totalTai = 0;
  let totalXiu = 0;
  
  Object.values(playerStats).forEach(stats => {
    totalTai += stats.totalTai;
    totalXiu += stats.totalXiu;
  });
  
  const totalBets = totalTai + totalXiu;
  
  // Tính tỷ lệ chênh lệch
  let recommendation = null;
  let loseSide = null;
  let difference = 0;
  let percentageDiff = 0;
  let suggestedIntensity = 'none';
  
  if (totalBets > 0) {
    difference = Math.abs(totalTai - totalXiu);
    percentageDiff = (difference / totalBets) * 100;
    
    // Xác định bên nào có tổng tiền cược nhiều hơn -> đó là bên thua
    if (totalTai > totalXiu) {
      loseSide = 'Tài';
      recommendation = 'Xỉu'; // Đề xuất Xỉu để người chơi đặt Tài thua
    } else if (totalXiu > totalTai) {
      loseSide = 'Xỉu';
      recommendation = 'Tài'; // Đề xuất Tài để người chơi đặt Xỉu thua
    }
    
    // Đề xuất mức độ dựa trên tỷ lệ chênh lệch
    if (percentageDiff >= 40) {
      suggestedIntensity = '100'; // Chênh lệch lớn -> 100%
    } else if (percentageDiff >= 30) {
      suggestedIntensity = '40';
    } else if (percentageDiff >= 10) {
      suggestedIntensity = '30';
    }
  }
  
  const betSummary = {
    totalTai,
    totalXiu,
    totalBets,
    difference,
    percentageDiff: percentageDiff.toFixed(2),
    recommendation,
    loseSide,
    suggestedIntensity,
    totalTriple1,
    totalTriple2,
    totalTriple3,
    totalTriple4,
    totalTriple5,
    totalTriple6,
    playerCount: Object.keys(playerStats).length,
    playerStats: Object.values(playerStats).map(stats => {
      const user = db.users.find(u => u.id === stats.userId);
      return {
        ...stats,
        playerName: user ? (user.nickname || user.username) : 'Unknown',
        playerId: user ? user.playerId : null
      };
    })
  };
  
  res.json({ success: true, betSummary });
});

app.post('/api/create-special-player', requireAuth, requireAdmin, (req, res) => {
  const { playerName, password, initialBalance } = req.body;
  const db = readDB();
  
  if (!playerName || !password) {
    return res.json({ success: false, message: 'Vui lòng nhập đầy đủ tên trang và mật khẩu' });
  }
  
  if (db.users.find(u => u.id === playerName || u.username === playerName)) {
    return res.json({ success: false, message: 'Tên trang đã tồn tại' });
  }
  
  const newUser = {
    id: playerName,
    username: playerName,
    password: password,
    nickname: `Người ${playerName}`,
    role: 'player',
    balance: initialBalance || 10000000,
    createdAt: new Date().toISOString(),
    specialPlayer: true
  };
  
  db.users.push(newUser);
  writeDB(db);
  
  const htmlContent = fs.readFileSync(path.join(__dirname, 'nguoi1.html'), 'utf8');
  const newHtmlPath = path.join(__dirname, `${playerName}.html`);
  fs.writeFileSync(newHtmlPath, htmlContent.replace(/nguoi1/g, playerName));
  
  const jsContent = fs.readFileSync(path.join(__dirname, 'nguoi1.js'), 'utf8');
  const newJsPath = path.join(__dirname, `${playerName}.js`);
  fs.writeFileSync(newJsPath, jsContent);
  
  res.json({ 
    success: true, 
    playerName: playerName,
    message: `Đã tạo trang /${playerName}`
  });
});

app.post('/api/create-player', requireAuth, requireAdmin, (req, res) => {
  const { nickname, password, initialBalance } = req.body;
  const db = readDB();
  
  if (!nickname || !password) {
    return res.json({ success: false, message: 'Vui lòng nhập đầy đủ tên và mật khẩu' });
  }
  
  if (password.length < 4) {
    return res.json({ success: false, message: 'Mật khẩu phải có ít nhất 4 ký tự' });
  }
  
  // Tìm ID cao nhất hiện có để tạo ID logic
  const playerUsers = db.users.filter(u => u.role === 'player' && u.playerId);
  let maxNumber = 0;
  playerUsers.forEach(u => {
    const match = u.playerId.match(/^P(\d+)$/);
    if (match) {
      const num = parseInt(match[1]);
      if (num > maxNumber) maxNumber = num;
    }
  });
  
  const nextNumber = maxNumber + 1;
  const playerId = 'P' + nextNumber.toString().padStart(3, '0'); // P001, P002, P003...
  
  // Tạo username ngẫu nhiên (6 ký tự)
  const playerCode = Math.random().toString(36).substring(2, 8).toUpperCase();
  
  const newUser = {
    id: 'player_' + Date.now(),
    playerId: playerId,
    username: playerCode,
    password: password,
    nickname: nickname || `Người chơi ${playerId}`,
    role: 'player',
    balance: initialBalance || 1000000,
    playerCode: playerCode,
    createdAt: new Date().toISOString()
  };
  
  db.users.push(newUser);
  writeDB(db);
  
  const playerLink = `${req.protocol}://${req.get('host')}/player/${playerId}`;
  
  console.log(`✅ Đã tạo người chơi mới: ${newUser.nickname} (${playerId} - ${playerCode})`);
  
  res.json({ success: true, user: newUser, playerLink, playerId, playerCode, password });
});

app.post('/api/update-player', requireAuth, requireAdmin, (req, res) => {
  const { playerId, username, password, balance } = req.body;
  const db = readDB();
  
  const player = db.users.find(u => u.id === playerId && u.role === 'player');
  if (!player) {
    return res.json({ success: false, message: 'Người chơi không tồn tại' });
  }
  
  if (username && username !== player.username) {
    const exists = db.users.find(u => u.username === username && u.id !== playerId);
    if (exists) {
      return res.json({ success: false, message: 'Tên đăng nhập đã tồn tại' });
    }
    player.username = username;
  }
  
  if (password) {
    player.password = password;
  }
  
  if (balance !== undefined && balance !== null && balance !== '') {
    const newBalance = parseInt(balance);
    if (isNaN(newBalance) || newBalance < 0) {
      return res.json({ success: false, message: 'Số dư không hợp lệ' });
    }
    player.balance = newBalance;
  }
  
  writeDB(db);
  
  io.emit('balanceUpdate', { userId: playerId, balance: player.balance });
  
  res.json({ success: true, player });
});

app.post('/api/deposit', requireAuth, requireAdmin, (req, res) => {
  const { userId, amount } = req.body;
  const db = readDB();
  const user = db.users.find(u => u.id === userId);
  
  if (user) {
    user.balance += amount;
    db.transactions.push({
      id: Date.now().toString(),
      userId,
      type: 'deposit',
      amount,
      timestamp: new Date().toISOString()
    });
    writeDB(db);
    io.emit('balanceUpdate', { userId, balance: user.balance });
    res.json({ success: true, balance: user.balance });
  } else {
    res.json({ success: false });
  }
});

app.post('/api/withdraw', requireAuth, requireAdmin, (req, res) => {
  const { userId, amount } = req.body;
  const db = readDB();
  const user = db.users.find(u => u.id === userId);
  
  if (user && user.balance >= amount) {
    user.balance -= amount;
    db.transactions.push({
      id: Date.now().toString(),
      userId,
      type: 'withdraw',
      amount,
      timestamp: new Date().toISOString()
    });
    writeDB(db);
    io.emit('balanceUpdate', { userId, balance: user.balance });
    res.json({ success: true, balance: user.balance });
  } else {
    res.json({ success: false, message: 'Không đủ số dư' });
  }
});

app.post('/api/delete-player', requireAuth, requireAdmin, (req, res) => {
  const { playerId } = req.body;
  const db = readDB();
  
  const playerIndex = db.users.findIndex(u => u.id === playerId && u.role === 'player');
  
  if (playerIndex === -1) {
    return res.json({ success: false, message: 'Không tìm thấy người chơi' });
  }
  
  const player = db.users[playerIndex];
  
  db.users.splice(playerIndex, 1);
  
  db.bets = db.bets.filter(b => b.userId !== playerId);
  db.transactions = db.transactions.filter(t => t.userId !== playerId);
  
  writeDB(db);
  
  console.log(`🗑️ Đã xóa người chơi: ${player.nickname || player.username} (${playerId})`);
  
  res.json({ success: true, message: 'Đã xóa người chơi thành công' });
});

app.get('/api/payment-config', (req, res) => {
  const db = readDB();
  if (!db.paymentConfig) {
    db.paymentConfig = {
      deposit: {
        accountNumber: '',
        accountName: '',
        bankName: '',
        qrCode: '',
        notice: 'Vui lòng chuyển khoản với nội dung: MÃ NGƯỜI CHƠI của bạn'
      },
      withdraw: {
        notice: 'Yêu cầu rút tiền sẽ được xử lý trong vòng 24 giờ'
      }
    };
    writeDB(db);
  }
  res.json({ success: true, config: db.paymentConfig });
});

app.post('/api/payment-config', requireAuth, requireAdmin, (req, res) => {
  const { depositConfig, withdrawConfig } = req.body;
  const db = readDB();
  
  if (!db.paymentConfig) {
    db.paymentConfig = {
      deposit: {},
      withdraw: {}
    };
  }
  
  if (depositConfig) {
    db.paymentConfig.deposit = {
      ...db.paymentConfig.deposit,
      ...depositConfig
    };
  }
  
  if (withdrawConfig) {
    db.paymentConfig.withdraw = {
      ...db.paymentConfig.withdraw,
      ...withdrawConfig
    };
  }
  
  writeDB(db);
  res.json({ success: true, config: db.paymentConfig });
});

app.post('/api/upload-qrcode', requireAuth, requireAdmin, (req, res) => {
  uploadQRCode.single('qrcode')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ success: false, message: 'File quá lớn! Kích thước tối đa: 10MB' });
      }
      return res.status(400).json({ success: false, message: 'Lỗi upload: ' + err.message });
    } else if (err) {
      return res.status(400).json({ success: false, message: err.message || 'Lỗi khi upload file' });
    }
    
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Không có file được upload' });
    }
    
    const fileUrl = `/uploads/qrcodes/${req.file.filename}`;
    res.json({ 
      success: true, 
      url: fileUrl,
      message: 'Upload QR code thành công'
    });
  });
});

app.post('/api/deposit-request', requireAuth, (req, res) => {
  const { amount, transferNote } = req.body;
  const db = readDB();
  
  if (!db.depositRequests) {
    db.depositRequests = [];
  }
  
  const request = {
    id: Date.now().toString(),
    userId: req.user.id,
    userName: req.user.nickname || req.user.username,
    amount: parseInt(amount),
    transferNote: transferNote || '',
    status: 'pending',
    timestamp: new Date().toISOString()
  };
  
  db.depositRequests.push(request);
  writeDB(db);
  
  res.json({ success: true, request });
});

app.get('/api/deposit-requests', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  if (!db.depositRequests) {
    db.depositRequests = [];
  }
  const requests = db.depositRequests
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  res.json({ success: true, requests });
});

app.post('/api/approve-deposit', requireAuth, requireAdmin, (req, res) => {
  const { requestId, approved } = req.body;
  const db = readDB();
  
  if (!db.depositRequests) {
    return res.json({ success: false, message: 'Không tìm thấy yêu cầu' });
  }
  
  const request = db.depositRequests.find(r => r.id === requestId);
  if (!request) {
    return res.json({ success: false, message: 'Không tìm thấy yêu cầu' });
  }
  
  if (request.status !== 'pending') {
    return res.json({ success: false, message: 'Yêu cầu đã được xử lý' });
  }
  
  request.status = approved ? 'approved' : 'rejected';
  request.processedAt = new Date().toISOString();
  
  if (approved) {
    const user = db.users.find(u => u.id === request.userId);
    if (user) {
      user.balance += request.amount;
      
      if (!db.transactions) {
        db.transactions = [];
      }
      
      db.transactions.push({
        id: Date.now().toString(),
        userId: request.userId,
        type: 'deposit',
        amount: request.amount,
        timestamp: new Date().toISOString(),
        note: `Nạp tiền qua yêu cầu #${requestId}`
      });
      
      io.emit('balanceUpdate', { userId: request.userId, balance: user.balance });
    }
  }
  
  writeDB(db);
  res.json({ success: true, request });
});

app.post('/api/withdraw-request', requireAuth, (req, res) => {
  const { amount, bankName, accountNumber, accountName } = req.body;
  const db = readDB();
  
  const user = db.users.find(u => u.id === req.user.id);
  if (!user) {
    return res.json({ success: false, message: 'Không tìm thấy người dùng' });
  }
  
  if (user.balance < amount) {
    return res.json({ success: false, message: 'Số dư không đủ' });
  }
  
  if (!db.withdrawRequests) {
    db.withdrawRequests = [];
  }
  
  const request = {
    id: Date.now().toString(),
    userId: req.user.id,
    userName: req.user.nickname || req.user.username,
    amount: parseInt(amount),
    bankName,
    accountNumber,
    accountName,
    status: 'pending',
    timestamp: new Date().toISOString()
  };
  
  db.withdrawRequests.push(request);
  writeDB(db);
  
  res.json({ success: true, request });
});

app.get('/api/withdraw-requests', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  if (!db.withdrawRequests) {
    db.withdrawRequests = [];
  }
  const requests = db.withdrawRequests
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  res.json({ success: true, requests });
});

app.post('/api/approve-withdraw', requireAuth, requireAdmin, (req, res) => {
  const { requestId, approved } = req.body;
  const db = readDB();
  
  if (!db.withdrawRequests) {
    return res.json({ success: false, message: 'Không tìm thấy yêu cầu' });
  }
  
  const request = db.withdrawRequests.find(r => r.id === requestId);
  if (!request) {
    return res.json({ success: false, message: 'Không tìm thấy yêu cầu' });
  }
  
  if (request.status !== 'pending') {
    return res.json({ success: false, message: 'Yêu cầu đã được xử lý' });
  }
  
  request.status = approved ? 'approved' : 'rejected';
  request.processedAt = new Date().toISOString();
  
  if (approved) {
    const user = db.users.find(u => u.id === request.userId);
    if (user) {
      if (user.balance < request.amount) {
        request.status = 'rejected';
        request.rejectReason = 'Số dư không đủ';
      } else {
        user.balance -= request.amount;
        
        if (!db.transactions) {
          db.transactions = [];
        }
        
        db.transactions.push({
          id: Date.now().toString(),
          userId: request.userId,
          type: 'withdraw',
          amount: request.amount,
          timestamp: new Date().toISOString(),
          note: `Rút tiền qua yêu cầu #${requestId}`
        });
        
        io.emit('balanceUpdate', { userId: request.userId, balance: user.balance });
      }
    }
  }
  
  writeDB(db);
  res.json({ success: true, request });
});

app.get('/api/bet-history', (req, res) => {
  const db = readDB();
  const approvedBets = db.bets
    .filter(b => b.status === 'approved' && b.won !== undefined)
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, 100);
  
  const betsWithUser = approvedBets.map(bet => {
    const user = db.users.find(u => u.id === bet.userId);
    
    let resultDisplay = bet.result || 'N/A';
    if (bet.resultNumber) {
      resultDisplay = `${bet.result} (${bet.resultNumber})`;
    }
    
    return {
      ...bet,
      userName: user ? (user.nickname || user.username) : bet.userId,
      balanceAfter: user ? user.balance : 0,
      resultDisplay: resultDisplay
    };
  });
  
  res.json({ success: true, bets: betsWithUser });
});

app.get('/api/bets', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  res.json({ success: true, bets: db.bets });
});

app.get('/api/bets/:userId', requireAuth, (req, res) => {
  if (req.user.role !== 'admin' && req.params.userId !== req.user.id) {
    return res.status(403).json({ success: false, message: 'Unauthorized' });
  }
  
  const db = readDB();
  const userBets = db.bets.filter(b => b.userId === req.params.userId);
  res.json({ success: true, bets: userBets });
});

app.get('/api/users', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  const users = db.users.map(u => ({
    id: u.id,
    username: u.username,
    nickname: u.nickname,
    playerId: u.playerId,
    playerCode: u.playerCode,
    role: u.role,
    balance: u.balance
  }));
  res.json({ success: true, users });
});

app.get('/api/transactions', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  res.json({ success: true, transactions: db.transactions });
});

app.get('/api/stats', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  const pendingBets = db.bets.filter(b => (b.status === 'pending' || b.status === 'approved') && !b.result);
  
  const stats = {
    tai: 0,
    xiu: 0,
    chan: 0,
    le: 0,
    total: 0,
    numbers: {}, // Thống kê theo số
    dice: {} // Thống kê theo mặt xúc xắc
  };
  
  // Khởi tạo các số từ 3-18
  for (let i = 3; i <= 18; i++) {
    stats.numbers[i] = 0;
  }
  
  // Khởi tạo các mặt xúc xắc 1-6
  for (let i = 1; i <= 6; i++) {
    stats.dice[i] = 0;
  }
  
  pendingBets.forEach(bet => {
    const type = bet.type.toLowerCase();
    if (type === 'tài') stats.tai += bet.amount;
    else if (type === 'xỉu') stats.xiu += bet.amount;
    else if (type === 'chẵn') stats.chan += bet.amount;
    else if (type === 'lẻ') stats.le += bet.amount;
    
    // Nếu đặt vào mặt xúc xắc
    if (bet.type.startsWith('dice')) {
      const diceNum = parseInt(bet.type.replace('dice', ''));
      if (diceNum >= 1 && diceNum <= 6) {
        stats.dice[diceNum] += bet.amount;
      }
    }
    
    // Nếu đặt vào số cụ thể
    if (!isNaN(bet.type)) {
      const num = parseInt(bet.type);
      if (num >= 3 && num <= 18) {
        stats.numbers[num] += bet.amount;
      }
    }
    
    stats.total += bet.amount;
  });
  
  const onlineUsersList = Array.from(onlineUsers.values());
  
  // Tính tổng số tiền của người online
  const totalOnlineBalance = onlineUsersList.reduce((sum, user) => {
    const dbUser = db.users.find(u => u.id === user.userId);
    return sum + (dbUser ? dbUser.balance : 0);
  }, 0);
  
  res.json({ 
    success: true, 
    stats,
    onlineUsers: onlineUsersList,
    onlineCount: onlineUsersList.length,
    totalOnlineBalance: totalOnlineBalance
  });
});

// API lấy player by code (không cần auth để player login)
app.get('/api/player-by-code/:code', (req, res) => {
  const db = readDB();
  const player = db.users.find(u => u.playerCode === req.params.code && u.role === 'player');
  
  if (!player) {
    return res.json({ success: false, message: 'Mã người chơi không hợp lệ' });
  }
  
  res.json({ success: true, player: {
    id: player.id,
    playerId: player.playerId,
    username: player.username,
    nickname: player.nickname,
    balance: player.balance,
    playerCode: player.playerCode
  }});
});

// API lấy player by playerId (P001, P002...) - không cần auth để hiển thị form login
app.get('/api/player-by-id/:playerId', (req, res) => {
  const db = readDB();
  const player = db.users.find(u => u.playerId === req.params.playerId && u.role === 'player');
  
  if (!player) {
    return res.json({ success: false, message: 'Người chơi không tồn tại' });
  }
  
  // Chỉ trả về thông tin cơ bản, không có mật khẩu
  res.json({ success: true, player: {
    playerId: player.playerId,
    nickname: player.nickname || player.playerId
  }});
});

// API đăng nhập cho player bằng playerId và password
app.post('/api/player-login/:playerId', (req, res) => {
  const { password } = req.body;
  const playerId = req.params.playerId;
  const db = readDB();
  
  const player = db.users.find(u => u.playerId === playerId && u.role === 'player');
  
  if (!player) {
    return res.json({ success: false, message: 'Người chơi không tồn tại' });
  }
  
  if (player.password !== password) {
    return res.json({ success: false, message: 'Mật khẩu không đúng' });
  }

  // SINGLE SESSION ENFORCEMENT FOR PLAYER ID LOGIN
  const existingUserSession = userSessions.get(player.id);
  if (existingUserSession) {
    const { sessionId: oldSessionId, socketId: oldSocketId } = existingUserSession;
    
    if (oldSocketId) {
      console.log(`🚫 [PLAYER ID LOGIN] Force logout: ${player.username} (Mã: ${player.playerId})`);
      io.to(oldSocketId).emit('forceLogout', { 
        message: `Tài khoản ${player.playerId} đã đăng nhập trên thiết bị khác` 
      });
    }
    
    sessions.delete(oldSessionId);
  }
  
  const sessionId = Date.now().toString() + Math.random().toString(36);
  sessions.set(sessionId, { 
    user: { 
      id: player.id, 
      playerId: player.playerId,
      username: player.username, 
      role: player.role, 
      balance: player.balance 
    },
    expiresAt: Date.now() + SESSION_TIMEOUT
  });

  // Store user session mapping
  userSessions.set(player.id, {
    sessionId: sessionId,
    socketId: null,
    userId: player.id,
    username: player.username,
    role: player.role
  });
  
  res.json({ 
    success: true, 
    sessionId,
    user: { 
      id: player.id, 
      playerId: player.playerId,
      username: player.username, 
      role: player.role, 
      balance: player.balance,
      nickname: player.nickname
    } 
  });
});

app.get('/api/players', requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  const players = db.users.filter(u => u.role === 'player').map(p => {
    // Đếm số lượng bets của player
    const playerBets = db.bets.filter(b => b.userId === p.id);
    const totalBets = playerBets.length;
    const wonBets = playerBets.filter(b => b.won === true).length;
    const lostBets = playerBets.filter(b => b.won === false).length;
    
    return {
      id: p.id,
      playerId: p.playerId || 'N/A',
      username: p.username,
      nickname: p.nickname || p.username,
      password: p.password,
      balance: p.balance,
      playerCode: p.playerCode,
      role: p.role,
      createdAt: p.createdAt,
      stats: {
        totalBets,
        wonBets,
        lostBets
      }
    };
  });
  res.json({ success: true, players });
});

// API lưu timeline segment vĩnh viễn
app.post('/api/save-timeline', requireAuth, requireAdmin, (req, res) => {
  try {
    const { name, videoName, duration, markers, createdAt } = req.body;
    
    const db = readDB();
    if (!db.videoSegments) {
      db.videoSegments = [];
    }
    
    const segment = {
      id: Date.now().toString(),
      name,
      videoName,
      duration,
      markers,
      createdAt: createdAt || new Date().toISOString()
    };
    
    db.videoSegments.push(segment);
    writeDB(db);
    
    console.log('💾 Đã lưu timeline segment:', segment.name);
    res.json({ success: true, segment });
  } catch (error) {
    console.error('Lỗi khi lưu timeline:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// API lấy danh sách timeline segments
app.get('/api/get-timelines', requireAuth, requireAdmin, (req, res) => {
  try {
    const db = readDB();
    const segments = db.videoSegments || [];
    res.json({ success: true, segments });
  } catch (error) {
    console.error('Lỗi khi lấy timeline:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// API xóa timeline segment
app.post('/api/delete-timeline', requireAuth, requireAdmin, (req, res) => {
  try {
    const { id } = req.body;
    const db = readDB();
    
    if (!db.videoSegments) {
      return res.json({ success: false, message: 'Không có segment nào' });
    }
    
    db.videoSegments = db.videoSegments.filter(s => s.id !== id);
    writeDB(db);
    
    console.log('🗑️ Đã xóa timeline segment:', id);
    res.json({ success: true });
  } catch (error) {
    console.error('Lỗi khi xóa timeline:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

io.on('connection', (socket) => {
  console.log('🔌 Client connected:', socket.id);
  
  socket.on('userOnline', (data) => {
    console.log('📨 Received userOnline event from:', socket.id, 'Data:', { username: data.username, role: data.role });
    // SECURITY: Verify session token before trusting role
    const sessionId = data.sessionId;
    const session = sessions.get(sessionId);
    
    if (!session || !session.user) {
      console.log(`⚠️ Invalid session for user online event: ${data.username}`);
      socket.emit('unauthorized', { message: 'Invalid session' });
      return;
    }
    
    // Use VERIFIED role from server session, not client-provided role
    const verifiedRole = session.user.role;
    const verifiedUserId = session.user.id;
    const verifiedUsername = session.user.username;
    
    // SINGLE SESSION ENFORCEMENT - CHỈ ÁP DỤNG CHO PLAYER
    if (verifiedRole === 'player') {
      const userSession = userSessions.get(verifiedUserId);
      if (userSession && userSession.sessionId === sessionId) {
        // Update socketId for this PLAYER's session
        userSession.socketId = socket.id;
        console.log(`🔗 [PLAYER] Updated socketId for user: ${verifiedUsername} (${verifiedUserId})`);
      } else if (userSession && userSession.sessionId !== sessionId) {
        // Session mismatch - force re-login for PLAYER
        console.log(`⚠️ [PLAYER] Session mismatch for user: ${verifiedUsername} - forcing re-login`);
        socket.emit('forceLogout', { message: 'Phiên đăng nhập không hợp lệ' });
        return;
      }
    } else {
      // ADMIN: Allow multiple connections, no enforcement
      console.log(`✅ [ADMIN] Multi-device connection: ${verifiedUsername}`);
    }
    
    console.log(`👤 User online: ${verifiedUsername} (${verifiedRole}) - Socket: ${socket.id}`);
    onlineUsers.set(socket.id, {
      socketId: socket.id,
      userId: verifiedUserId,
      username: verifiedUsername,
      role: verifiedRole,
      connectedAt: new Date().toISOString()
    });
    
    // Nếu là admin (VERIFIED), join vào room 'admins'
    if (verifiedRole === 'admin') {
      socket.join('admins');
      console.log(`✅ Admin ${verifiedUsername} joined admins room (VERIFIED)`);
    }
    
    io.emit('onlineUsersUpdate', {
      count: onlineUsers.size,
      users: Array.from(onlineUsers.values())
    });
    
    // Gửi trạng thái betting hiện tại cho người chơi mới kết nối
    socket.emit('bettingPhase', { 
      isBetting: isBettingOpen,
      expectedCloseAtTimestamp: expectedCloseAtTimestamp 
    });
    
    // ✅ GỬI LẠI TRẠNG THÁI VIDEO nếu video đang phát
    if (isVideoPlaying && currentVideoUrl) {
      console.log(`🔊 Gửi lại videoStarted cho người chơi mới: ${verifiedUsername} - URL: ${currentVideoUrl}`);
      socket.emit('videoStarted', {
        videoUrl: currentVideoUrl,
        currentTime: currentVideoTime
      });
    }
    
    // Gửi trạng thái khóa video cho người chơi mới kết nối
    socket.emit('playerVideoControlStatus', { isLocked: isPlayerVideoControlLocked });
  });
  
  socket.on('startCamera', (data) => {
    if (!socket._frameCount) socket._frameCount = 0;
    socket._frameCount++;
    if (socket._frameCount % 100 === 0) {
      console.log(`📹 Received frame #${socket._frameCount} from ${socket.id}`);
    }
    socket.broadcast.emit('cameraStream', data);
  });
  
  socket.on('stopCamera', () => {
    socket.broadcast.emit('cameraStop');
    console.log('📹 Camera stopped - broadcasting to all viewers');
  });
  
  // Video audio events - để phát âm thanh cho video file
  socket.on('videoStarted', (data) => {
    // ✅ LƯU TRẠNG THÁI VIDEO cho người chơi mới vào
    currentVideoUrl = data.videoUrl;
    currentVideoTime = data.currentTime || 0;
    isVideoPlaying = true;
    
    socket.broadcast.emit('videoStarted', data);
    console.log('🔊 Video started with audio - broadcasting URL to all viewers');
  });
  
  socket.on('videoStopped', () => {
    // ✅ CLEAR TRẠNG THÁI VIDEO
    currentVideoUrl = null;
    currentVideoTime = 0;
    isVideoPlaying = false;
    
    socket.broadcast.emit('videoStopped');
    console.log('🔇 Video stopped - broadcasting to all viewers');
  });
  
  // 🔄 ĐỒNG BỘ THỜI GIAN VIDEO TỪ ADMIN ĐẾN PLAYERS
  socket.on('videoTimeSync', (data) => {
    // ✅ CẬP NHẬT THỜI GIAN VIDEO hiện tại
    if (isVideoPlaying && data.currentTime !== undefined) {
      currentVideoTime = data.currentTime;
    }
    
    socket.broadcast.emit('videoTimeSync', data);
    console.log(`🔄 Video time sync: ${data.currentTime.toFixed(2)}s - broadcasting to all players`);
  });
  
  // 📡 PLAYER YÊU CẦU ĐỒNG BỘ THỜI GIAN VIDEO HIỆN TẠI
  socket.on('requestVideoTimeSync', () => {
    console.log('📡 Player yêu cầu đồng bộ thời gian video - chuyển tiếp đến Admin');
    // Chuyển tiếp yêu cầu đến tất cả admins
    io.to('admins').emit('sendCurrentVideoTime', { requesterId: socket.id });
  });
  
  socket.on('updateFreezePixel', (data) => {
    const userInfo = onlineUsers.get(socket.id);
    if (userInfo && userInfo.role === 'admin') {
      io.emit('updateFreezePixel', data);
      console.log(`📸 Admin updated freeze pixel position: ${data.pixel}px - broadcasting to all players`);
    }
  });
  
  socket.on('updateFreezePixelTop', (data) => {
    const userInfo = onlineUsers.get(socket.id);
    if (userInfo && userInfo.role === 'admin') {
      io.emit('updateFreezePixelTop', data);
      console.log(`📸 Admin updated freeze pixel TOP position: ${data.pixel}px - broadcasting to all players`);
    }
  });
  
  socket.on('adminDiceSelected', (data) => {
    const userInfo = onlineUsers.get(socket.id);
    if (userInfo && userInfo.role === 'admin') {
      io.emit('adminDiceSelected', data);
    }
  });
  
  // 🎬 ADMIN GỬI LỆNH ĐỨNG HÌNH VIDEO KHI CHỌN KẾT QUẢ (CHỈ ADMIN MỚI CÓ QUYỀN)
  socket.on('freezePlayerVideo', (data) => {
    const userInfo = onlineUsers.get(socket.id);
    // 🔐 BẢO MẬT: Chỉ admin mới được phép gửi lệnh freeze video
    if (!userInfo || userInfo.role !== 'admin') {
      console.log(`🚫 Từ chối freezePlayerVideo từ non-admin: ${userInfo?.username || 'Unknown'}`);
      return;
    }
    io.emit('freezePlayerVideo', data);
    console.log(`🎬 Admin ${userInfo.username} gửi lệnh đứng hình video: freeze=${data.freeze}`);
  });
  
  socket.on('timerStart', (data) => {
    const userInfo = onlineUsers.get(socket.id);
    if (userInfo && userInfo.role === 'admin') {
      io.emit('timerStart', data);
    }
  });
  
  socket.on('timerUpdate', (data) => {
    const userInfo = onlineUsers.get(socket.id);
    if (userInfo && userInfo.role === 'admin') {
      io.emit('timerUpdate', data);
    }
  });
  
  socket.on('timerEnd', () => {
    const userInfo = onlineUsers.get(socket.id);
    if (userInfo && userInfo.role === 'admin') {
      io.emit('timerEnd');
    }
  });
  
  socket.on('bettingPhase', (data) => {
    const userInfo = onlineUsers.get(socket.id);
    if (userInfo && userInfo.role === 'admin') {
      isBettingOpen = data.isBetting;
      io.emit('bettingPhase', data);
    }
  });
  
  socket.on('bettingMessage', (data) => {
    const userInfo = onlineUsers.get(socket.id);
    if (userInfo && userInfo.role === 'admin') {
      io.emit('bettingMessage', data);
    }
  });
  
  socket.on('playerRequestVideo', (data) => {
    const userInfo = onlineUsers.get(socket.id);
    
    if (isPlayerVideoControlLocked) {
      console.log(`🔒 Người chơi ${userInfo?.username || 'Unknown'} bị khóa, không thể chọn video`);
      socket.emit('playerControlLocked', { message: 'Admin đã khóa chức năng chọn video' });
      return;
    }
    
    console.log(`🎬 Người chơi ${userInfo?.username || 'Unknown'} yêu cầu phát video ${data.videoIndex} (nút ${data.buttonName})`);
    io.emit('playerRequestVideo', {
      videoIndex: data.videoIndex,
      buttonName: data.buttonName,
      playerName: userInfo?.username || 'Unknown',
      playerId: userInfo?.userId || 'Unknown'
    });
  });
  
  socket.on('togglePlayerVideoControl', (data) => {
    const userInfo = onlineUsers.get(socket.id);
    if (userInfo && userInfo.role === 'admin') {
      isPlayerVideoControlLocked = data.isLocked;
      console.log(`🔐 Admin ${data.isLocked ? 'KHÓA' : 'MỞ KHÓA'} chức năng chọn video cho người chơi`);
      io.emit('playerVideoControlStatus', { isLocked: isPlayerVideoControlLocked });
    }
  });
  
  socket.on('heartbeat', () => {
    socket.emit('heartbeat-ack');
  });
  
  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
    
    // SINGLE SESSION ENFORCEMENT - CHỈ ÁP DỤNG CHO PLAYER
    const userInfo = onlineUsers.get(socket.id);
    if (userInfo && userInfo.role === 'player') {
      const userSession = userSessions.get(userInfo.userId);
      if (userSession && userSession.socketId === socket.id) {
        // Clear socketId but keep session valid for reconnection (PLAYER only)
        userSession.socketId = null;
        console.log(`🔌 [PLAYER] Cleared socketId for user: ${userInfo.username} (${userInfo.userId})`);
      }
    } else if (userInfo && userInfo.role === 'admin') {
      console.log(`🔌 [ADMIN] Disconnected: ${userInfo.username}`);
    }
    
    onlineUsers.delete(socket.id);
    io.emit('onlineUsersUpdate', {
      count: onlineUsers.size,
      users: Array.from(onlineUsers.values())
    });
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
  
  console.log('📊 Khởi tạo hệ thống...');
  migratePlayersWithoutPlayerId();
  cleanOldBets();
  backupDatabase();
  
  setInterval(() => {
    cleanOldBets();
  }, 24 * 60 * 60 * 1000);
  
  setInterval(() => {
    backupDatabase();
  }, 12 * 60 * 60 * 1000);
  
  console.log('✅ Hệ thống đã sẵn sàng:');
  console.log('   - Lịch sử cược được lưu vĩnh viễn trong db.json');
  console.log('   - Tự động xóa lịch sử cũ hơn 30 ngày (mỗi 24 giờ)');
  console.log('   - Tự động backup database (mỗi 12 giờ)');
  console.log('   - Backup được lưu trong thư mục: ./backups/');
});
