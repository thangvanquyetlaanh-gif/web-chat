const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

if (!fs.existsSync('./uploads')) fs.mkdirSync('./uploads');

const storage = multer.diskStorage({
    destination: './uploads/',
    filename: (req, file, cb) => cb(null, Date.now() + '-' + Math.round(Math.random() * 1E5) + path.extname(file.originalname))
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static('uploads'));
app.use(express.static('public'));

const sessionMiddleware = session({
    secret: 'bi-mat-cua-admin-999',
    resave: false,
    saveUninitialized: false
});
app.use(sessionMiddleware);
io.engine.use(sessionMiddleware);

const DEFAULT_AVATAR = 'https://flaticon.com';

const db = new sqlite3.Database('./chat_v2.db');
db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE,
        password TEXT,
        role TEXT DEFAULT 'user',
        avatar TEXT DEFAULT '${DEFAULT_AVATAR}',
        is_banned INTEGER DEFAULT 0
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sender TEXT,
        receiver TEXT DEFAULT 'ALL',
        content TEXT,
        image_url TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT,
        content TEXT,
        image_url TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
});

// Đăng ký & Đăng nhập
app.post('/api/register', async (req, res) => {
    const { username, password } = req.body;
    const hashedPassword = await bcrypt.hash(password, 10);
    const role = username.toLowerCase() === 'admin' ? 'admin' : 'user';
    db.run(`INSERT INTO users (username, password, role, avatar) VALUES (?, ?, ?, ?)`,
        [username, hashedPassword, role, DEFAULT_AVATAR], function(err) {
            if (err) return res.status(400).json({ error: 'Tên tài khoản đã tồn tại!' });
            res.json({ success: true });
        });
});

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    db.get(`SELECT * FROM users WHERE username = ?`, [username], async (err, user) => {
        if (!user || !(await bcrypt.compare(password, user.password))) return res.status(400).json({ error: 'Sai tài khoản hoặc mật khẩu!' });
        if (user.is_banned) return res.status(403).json({ error: 'Tài khoản của bạn đã bị khóa!' });
        req.session.user = { id: user.id, username: user.username, role: user.role, avatar: user.avatar };
        res.json({ success: true, user: req.session.user });
    });
});

app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
});

// Lấy thông tin khởi tạo & danh sách user kèm avatar
app.get('/api/init', (req, res) => {
    if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
    db.all(`SELECT username, role, avatar FROM users WHERE is_banned = 0`, [], (err, users) => {
        const me = users.find(u => u.username === req.session.user.username) || req.session.user;
        req.session.user.avatar = me.avatar;
        res.json({ user: req.session.user, users });
    });
});

// Upload ảnh chung (Chat & Bảng tin)
app.post('/api/upload', upload.single('image'), (req, res) => {
    if (!req.session.user || !req.file) return res.status(400).json({ error: 'Không nhận được file ảnh' });
    res.json({ imageUrl: `/uploads/${req.file.filename}` });
});

// Cập nhật Ảnh đại diện (Avatar)
app.post('/api/avatar', upload.single('avatar'), (req, res) => {
    if (!req.session.user || !req.file) return res.status(400).json({ error: 'Lỗi tải avatar' });
    const avatarUrl = `/uploads/${req.file.filename}`;
    db.run(`UPDATE users SET avatar = ? WHERE id = ?`, [avatarUrl, req.session.user.id], () => {
        req.session.user.avatar = avatarUrl;
        io.emit('avatar_updated', { username: req.session.user.username, avatar: avatarUrl });
        res.json({ success: true, avatar: avatarUrl });
    });
});

// API Tin nhắn
app.get('/api/messages/:target', (req, res) => {
    if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
    const me = req.session.user.username;
    const target = req.params.target;
    const query = target === 'ALL'
        ? `SELECT m.*, u.avatar FROM messages m LEFT JOIN users u ON m.sender = u.username WHERE m.receiver = 'ALL' ORDER BY m.id ASC LIMIT 150`
        : `SELECT m.*, u.avatar FROM messages m LEFT JOIN users u ON m.sender = u.username WHERE (m.sender = ? AND m.receiver = ?) OR (m.sender = ? AND m.receiver = ?) ORDER BY m.id ASC LIMIT 150`;
    const params = target === 'ALL' ? [] : [me, target, target, me];
    db.all(query, params, (err, rows) => res.json(rows || []));
});

// API Bảng tin (Posts)
app.get('/api/posts', (req, res) => {
    if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
    db.all(`SELECT p.*, u.avatar FROM posts p LEFT JOIN users u ON p.username = u.username ORDER BY p.id DESC LIMIT 50`, [], (err, rows) => {
        res.json(rows || []);
    });
});

app.post('/api/posts', (req, res) => {
    if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
    const { content, imageUrl } = req.body;
    db.run(`INSERT INTO posts (username, content, image_url) VALUES (?, ?, ?)`,
        [req.session.user.username, content, imageUrl || null], function(err) {
            if (err) return res.status(500).json({ error: 'Lỗi đăng bài' });
            const newPost = {
                id: this.lastID,
                username: req.session.user.username,
                avatar: req.session.user.avatar,
                content,
                image_url: imageUrl || null,
                timestamp: new Date().toISOString()
            };
            io.emit('new_post', newPost);
            res.json({ success: true });
        });
});

// --- KHU VỰC QUYỀN LỰC ADMIN ---
const isAdmin = (req, res, next) => {
    if (req.session.user && req.session.user.role === 'admin') next();
    else res.status(403).json({ error: 'Từ chối truy cập' });
};

app.get('/api/admin/users', isAdmin, (req, res) => {
    db.all(`SELECT id, username, role, avatar, is_banned FROM users`, [], (err, users) => res.json(users));
});

app.post('/api/admin/ban', isAdmin, (req, res) => {
    db.run(`UPDATE users SET is_banned = ? WHERE id = ?`, [req.body.banStatus, req.body.userId], () => res.json({ success: true }));
});

app.post('/api/admin/reset-password', isAdmin, async (req, res) => {
    const hashed = await bcrypt.hash(req.body.newPassword, 10);
    db.run(`UPDATE users SET password = ? WHERE id = ?`, [hashed, req.body.userId], () => res.json({ success: true }));
});

app.delete('/api/admin/clear-images', isAdmin, (req, res) => {
    fs.readdir('./uploads', (err, files) => {
        if (!err) for (const file of files) fs.unlinkSync(path.join('./uploads', file));
        db.run(`UPDATE messages SET image_url = NULL WHERE image_url IS NOT NULL`);
        db.run(`UPDATE posts SET image_url = NULL WHERE image_url IS NOT NULL`, [], () => {
            io.emit('reload_all');
            res.json({ success: true });
        });
    });
});

app.delete('/api/admin/message/:id', isAdmin, (req, res) => {
    db.run(`DELETE FROM messages WHERE id = ?`, [req.params.id], () => {
        io.emit('delete_message', req.params.id);
        res.json({ success: true });
    });
});

app.delete('/api/admin/post/:id', isAdmin, (req, res) => {
    db.run(`DELETE FROM posts WHERE id = ?`, [req.params.id], () => {
        io.emit('delete_post', req.params.id);
        res.json({ success: true });
    });
});

// Socket.io Chat
const userSockets = new Map();
io.on('connection', (socket) => {
    const user = socket.request.session.user;
    if (!user) return;
    userSockets.set(user.username, socket.id);

    socket.on('send_message', (data) => {
        const receiver = data.receiver || 'ALL';
        db.get(`SELECT avatar FROM users WHERE username = ?`, [user.username], (err, row) => {
            const avatar = row ? row.avatar : DEFAULT_AVATAR;
            db.run(`INSERT INTO messages (sender, receiver, content, image_url) VALUES (?, ?, ?, ?)`,
                [user.username, receiver, data.content, data.imageUrl || null], function(err) {
                    if (!err) {
                        const msgObj = { id: this.lastID, sender: user.username, avatar, receiver, content: data.content, image_url: data.imageUrl || null };
                        if (receiver === 'ALL') io.emit('new_message', msgObj);
                        else {
                            socket.emit('new_message', msgObj);
                            const targetSocketId = userSockets.get(receiver);
                            if (targetSocketId) io.to(targetSocketId).emit('new_message', msgObj);
                        }
                    }
                });
        });
    });

    socket.on('disconnect', () => userSockets.delete(user.username));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log(`Server chạy tại cổng ${PORT}`));
