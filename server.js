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
const upload = multer({ storage, limits: { fileSize: 15 * 1024 * 1024 } });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static('uploads'));
app.use(express.static('public'));

const sessionMiddleware = session({ secret: 'bi-mat-admin-999', resave: false, saveUninitialized: false });
app.use(sessionMiddleware);
io.engine.use(sessionMiddleware);

const DEFAULT_AVATAR = 'https://flaticon.com';
const db = new sqlite3.Database('./social_v4.db');

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, role TEXT DEFAULT 'user', avatar TEXT DEFAULT '${DEFAULT_AVATAR}', fullname TEXT DEFAULT '', gender TEXT DEFAULT 'Khác', phone TEXT DEFAULT '', birthday TEXT DEFAULT '', hide_birthday INTEGER DEFAULT 0, bio TEXT DEFAULT '', is_banned INTEGER DEFAULT 0)`);
    db.run(`CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT, receiver TEXT DEFAULT 'ALL', content TEXT, image_url TEXT, timestamp DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    db.run(`CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT, content TEXT, image_url TEXT, shared_from TEXT DEFAULT NULL, timestamp DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    db.run(`CREATE TABLE IF NOT EXISTS post_likes (post_id INTEGER, username TEXT, PRIMARY KEY (post_id, username))`);
    db.run(`CREATE TABLE IF NOT EXISTS post_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER, username TEXT, content TEXT, timestamp DATETIME DEFAULT CURRENT_TIMESTAMP)`);
});

app.post('/api/register', async (req, res) => {
    const { username, password, fullname, gender, phone, birthday, hide_birthday } = req.body;
    const hashed = await bcrypt.hash(password, 10);
    const role = username.toLowerCase() === 'admin' ? 'admin' : 'user';
    db.run(`INSERT INTO users (username, password, role, avatar, fullname, gender, phone, birthday, hide_birthday) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [username, hashed, role, DEFAULT_AVATAR, fullname || username, gender || 'Khác', phone || '', birthday || '', hide_birthday ? 1 : 0], function(err) {
            if (err) return res.status(400).json({ error: 'Tên tài khoản đã tồn tại!' });
            res.json({ success: true });
        });
});

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    db.get(`SELECT * FROM users WHERE username = ?`, [username], async (err, user) => {
        if (!user || !(await bcrypt.compare(password, user.password))) return res.status(400).json({ error: 'Sai tài khoản hoặc mật khẩu!' });
        if (user.is_banned) return res.status(403).json({ error: 'Tài khoản đã bị khóa!' });
        req.session.user = { id: user.id, username: user.username, role: user.role, avatar: user.avatar };
        res.json({ success: true, user: req.session.user });
    });
});

app.post('/api/logout', (req, res) => { req.session.destroy(); res.json({ success: true }); });

app.get('/api/init', (req, res) => {
    if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
    db.all(`SELECT username, role, avatar, fullname FROM users WHERE is_banned = 0`, [], (err, users) => {
        db.get(`SELECT id, username, role, avatar, fullname, gender, phone, birthday, hide_birthday, bio FROM users WHERE username = ?`, [req.session.user.username], (err, me) => {
            if (me) req.session.user = me;
            res.json({ user: req.session.user, users });
        });
    });
});

app.post('/api/upload', upload.single('image'), (req, res) => {
    if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
    if (!req.file) return res.status(400).json({ error: 'Không nhận được file ảnh' });
    res.json({ imageUrl: `/uploads/${req.file.filename}` });
});

app.post('/api/avatar', upload.single('avatar'), (req, res) => {
    if (!req.session.user || !req.file) return res.status(400).json({ error: 'Lỗi tải avatar' });
    const avatarUrl = `/uploads/${req.file.filename}`;
    db.run(`UPDATE users SET avatar = ? WHERE id = ?`, [avatarUrl, req.session.user.id], () => {
        req.session.user.avatar = avatarUrl;
        res.json({ success: true, avatar: avatarUrl });
    });
});

require('./routes_social')(app, db, io, bcrypt, fs, path);

const userSockets = new Map();
io.on('connection', (socket) => {
    const user = socket.request.session.user;
    if (!user) return;
    userSockets.set(user.username, socket.id);

    socket.on('send_message', (data) => {
        const receiver = data.receiver || 'ALL';
        db.get(`SELECT avatar, role FROM users WHERE username = ?`, [user.username], (err, row) => {
            const avatar = row ? row.avatar : DEFAULT_AVATAR;
            const role = row ? row.role : 'user';
            db.run(`INSERT INTO messages (sender, receiver, content, image_url) VALUES (?, ?, ?, ?)`,
                [user.username, receiver, data.content, data.imageUrl || null], function(err) {
                    if (!err) {
                        const msgObj = { id: this.lastID, sender: user.username, role, avatar, receiver, content: data.content, image_url: data.imageUrl || null };
                        if (receiver === 'ALL') io.emit('new_message', msgObj);
                        else {
                            socket.emit('new_message', msgObj);
                            const targetId = userSockets.get(receiver);
                            if (targetId) io.to(targetId).emit('new_message', msgObj);
                        }
                    }
                });
        });
    });
    socket.on('disconnect', () => userSockets.delete(user.username));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log(`Server chạy tại cổng ${PORT}`));
