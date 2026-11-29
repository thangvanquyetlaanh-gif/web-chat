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
    filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname))
});
const upload = multer({ storage });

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

const db = new sqlite3.Database('./chat_pro.db');
db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE,
        password TEXT,
        role TEXT DEFAULT 'user',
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
});

app.post('/api/register', async (req, res) => {
    const { username, password } = req.body;
    const hashedPassword = await bcrypt.hash(password, 10);
    const role = username.toLowerCase() === 'admin' ? 'admin' : 'user';
    db.run(`INSERT INTO users (username, password, role) VALUES (?, ?, ?)`, [username, hashedPassword, role], function(err) {
        if (err) return res.status(400).json({ error: 'Tên tài khoản đã tồn tại!' });
        res.json({ success: true });
    });
});

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    db.get(`SELECT * FROM users WHERE username = ?`, [username], async (err, user) => {
        if (!user || !(await bcrypt.compare(password, user.password))) return res.status(400).json({ error: 'Sai tài khoản hoặc mật khẩu!' });
        if (user.is_banned) return res.status(403).json({ error: 'Tài khoản của bạn đã bị khóa!' });
        req.session.user = { id: user.id, username: user.username, role: user.role };
        res.json({ success: true, user: req.session.user });
    });
});

app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
});

app.get('/api/init', (req, res) => {
    if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
    db.all(`SELECT username, role FROM users WHERE is_banned = 0`, [], (err, users) => {
        res.json({ user: req.session.user, users });
    });
});

app.get('/api/messages/:target', (req, res) => {
    if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
    const me = req.session.user.username;
    const target = req.params.target;
    if (target === 'ALL') {
        db.all(`SELECT * FROM messages WHERE receiver = 'ALL' ORDER BY id ASC LIMIT 150`, [], (err, rows) => res.json(rows));
    } else {
        db.all(`SELECT * FROM messages WHERE (sender = ? AND receiver = ?) OR (sender = ? AND receiver = ?) ORDER BY id ASC LIMIT 150`,
            [me, target, target, me], (err, rows) => res.json(rows));
    }
});

app.post('/api/upload', upload.single('image'), (req, res) => {
    if (!req.session.user || !req.file) return res.status(400).json({ error: 'Lỗi tải ảnh' });
    res.json({ imageUrl: `/uploads/${req.file.filename}` });
});

const isAdmin = (req, res, next) => {
    if (req.session.user && req.session.user.role === 'admin') next();
    else res.status(403).json({ error: 'Từ chối truy cập' });
};

app.get('/api/admin/users', isAdmin, (req, res) => {
    db.all(`SELECT id, username, role, is_banned FROM users`, [], (err, users) => res.json(users));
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
        db.run(`UPDATE messages SET image_url = NULL WHERE image_url IS NOT NULL`, [], () => {
            io.emit('reload_chat');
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

const userSockets = new Map();
io.on('connection', (socket) => {
    const user = socket.request.session.user;
    if (!user) return;
    userSockets.set(user.username, socket.id);

    socket.on('send_message', (data) => {
        const receiver = data.receiver || 'ALL';
        db.run(`INSERT INTO messages (sender, receiver, content, image_url) VALUES (?, ?, ?, ?)`,
            [user.username, receiver, data.content, data.imageUrl || null], function(err) {
                if (!err) {
                    const msgObj = { id: this.lastID, sender: user.username, receiver, content: data.content, image_url: data.imageUrl || null };
                    if (receiver === 'ALL') io.emit('new_message', msgObj);
                    else {
                        socket.emit('new_message', msgObj);
                        const targetSocketId = userSockets.get(receiver);
                        if (targetSocketId) io.to(targetSocketId).emit('new_message', msgObj);
                    }
                }
            });
    });

    socket.on('disconnect', () => userSockets.delete(user.username));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log(`Server chạy tại cổng ${PORT}`));
