const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const path = require('path');
const fs = require('fs');
const { connectDB, User, Message, Post, DEFAULT_AVATAR } = require('./db');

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

connectDB().catch(err => console.error('Lỗi MongoDB:', err));

app.get('/default-avatar.svg', (req, res) => {
    res.type('image/svg+xml');
    res.send(`<svg xmlns="http://w3.org" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#e0f2fe"/><ellipse cx="50" cy="58" rx="26" ry="32" fill="#1e293b"/><ellipse cx="50" cy="62" rx="18" ry="24" fill="#ffffff"/><circle cx="50" cy="32" r="18" fill="#1e293b"/><circle cx="44" cy="29" r="3" fill="#ffffff"/><circle cx="56" cy="29" r="3" fill="#ffffff"/><polygon points="45,35 55,35 50,42" fill="#f59e0b"/><ellipse cx="38" cy="88" rx="8" ry="4" fill="#f59e0b"/><ellipse cx="62" cy="88" rx="8" ry="4" fill="#f59e0b"/></svg>`);
});

app.post('/api/register', async (req, res) => {
    try {
        const { username, password, fullname, gender, phone, birthday, hide_birthday } = req.body;
        const hashed = await bcrypt.hash(password, 10);
        await User.create({
            username, password: hashed,
            role: username.toLowerCase() === 'admin' ? 'admin' : 'user',
            fullname: fullname || username, gender: gender || 'Khác',
            phone: phone || '', birthday: birthday || '', hide_birthday: !!hide_birthday
        });
        res.json({ success: true });
    } catch (e) { res.status(400).json({ error: 'Tên tài khoản đã tồn tại!' }); }
});

app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    const user = await User.findOne({ username });
    if (!user || !(await bcrypt.compare(password, user.password))) return res.status(400).json({ error: 'Sai tài khoản hoặc mật khẩu!' });
    if (user.is_banned) {
        if (user.ban_until > 0 && Date.now() > user.ban_until) {
            user.is_banned = false; user.ban_reason = ''; user.ban_until = 0; await user.save();
        } else {
            const t = user.ban_until > 0 ? `đến ${new Date(user.ban_until).toLocaleString('vi-VN')}` : 'Vĩnh viễn';
            return res.status(403).json({ error: `🚫 TÀI KHOẢN BỊ KHÓA!\n• Lý do: ${user.ban_reason || 'Vi phạm'}\n• Thời hạn: ${t}` });
        }
    }
    req.session.user = { id: user._id.toString(), username: user.username, role: user.role, avatar: user.avatar };
    res.json({ success: true, user: req.session.user });
});

app.post('/api/logout', (req, res) => { req.session.destroy(); res.json({ success: true }); });

app.get('/api/init', async (req, res) => {
    if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
    const me = await User.findOne({ username: req.session.user.username }).lean();
    if (!me || me.is_banned) { req.session.destroy(); return res.status(403).json({ error: 'Tài khoản bị khóa' }); }
    const users = await User.find({ is_banned: false }, 'username role avatar fullname').lean();
    me.id = me._id.toString();
    req.session.user = me;
    res.json({ user: me, users });
});

app.post('/api/upload', upload.single('image'), (req, res) => {
    if (!req.session.user || !req.file) return res.status(400).json({ error: 'Lỗi tải ảnh' });
    res.json({ imageUrl: `/uploads/${req.file.filename}` });
});

app.post('/api/avatar', upload.single('avatar'), async (req, res) => {
    if (!req.session.user || !req.file) return res.status(400).json({ error: 'Lỗi tải avatar' });
    const avatarUrl = `/uploads/${req.file.filename}`;
    await User.updateOne({ username: req.session.user.username }, { avatar: avatarUrl });
    req.session.user.avatar = avatarUrl;
    res.json({ success: true, avatar: avatarUrl });
});

require('./routes_social')(app, { User, Message, Post, DEFAULT_AVATAR }, io, bcrypt, fs, path);

const userSockets = new Map();
app.set('userSockets', userSockets);

io.on('connection', (socket) => {
    const user = socket.request.session.user;
    if (!user) return;
    userSockets.set(user.username, socket.id);

    socket.on('send_message', async (data) => {
        const receiver = data.receiver || 'ALL';
        const u = await User.findOne({ username: user.username });
        const msg = await Message.create({ sender: user.username, receiver, content: data.content, image_url: data.imageUrl || null });
        const msgObj = { id: msg._id.toString(), sender: user.username, role: u?.role || 'user', avatar: u?.avatar || DEFAULT_AVATAR, receiver, content: data.content, image_url: data.imageUrl || null };
        if (receiver === 'ALL') io.emit('new_message', msgObj);
        else {
            socket.emit('new_message', msgObj);
            const targetId = userSockets.get(receiver);
            if (targetId) io.to(targetId).emit('new_message', msgObj);
        }
    });
    socket.on('disconnect', () => userSockets.delete(user.username));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log(`Server chạy tại cổng ${PORT}`));
