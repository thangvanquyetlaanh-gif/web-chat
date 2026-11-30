module.exports = function(app, { User, Message, Post, DEFAULT_AVATAR }, io, bcrypt, fs, path) {
    function getVipBadge(role, pts) {
        if (role === 'admin') return '👑 Admin Tối Thượng';
        if (pts >= 100) return '👑 VIP Kim Cương';
        if (pts >= 50) return '💎 VIP Vàng';
        if (pts >= 20) return '⭐ VIP Bạc';
        return '🐧 Chim Cánh Cụt Tập Sự';
    }

    app.post('/api/game/win', async (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const u = await User.findOneAndUpdate({ username: req.session.user.username }, { $inc: { game_points: Number(req.body.points) || 5 } }, { new: true });
        res.json({ success: true, game_points: u.game_points, badge: getVipBadge(u.role, u.game_points) });
    });

    app.get('/api/game/leaderboard', async (req, res) => {
        const list = await User.find({ is_banned: false }).sort({ game_points: -1 }).limit(10).lean();
        res.json(list.map(u => ({ ...u, badge: getVipBadge(u.role, u.game_points) })));
    });

    app.get('/api/profile/:username', async (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const u = await User.findOne({ username: req.params.username }).lean();
        if (!u) return res.status(404).json({ error: 'Không tìm thấy' });
        const isSelfOrAdmin = req.session.user.role === 'admin' || req.session.user.username === u.username;
        u.birthday = (u.hide_birthday && !isSelfOrAdmin) ? '🔒 Đã ẩn' : (u.birthday || 'Chưa cập nhật');
        u.badge = getVipBadge(u.role, u.game_points);
        res.json(u);
    });

    app.post('/api/profile', async (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const { fullname, gender, phone, birthday, hide_birthday, bio } = req.body;
        await User.updateOne({ username: req.session.user.username }, { fullname, gender, phone, birthday, hide_birthday: !!hide_birthday, bio });
        res.json({ success: true });
    });

    app.post('/api/change-password', async (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const u = await User.findOne({ username: req.session.user.username });
        if (!u || !(await bcrypt.compare(req.body.oldPassword, u.password))) return res.status(400).json({ error: 'Mật khẩu hiện tại không đúng!' });
        u.password = await bcrypt.hash(req.body.newPassword, 10);
        await u.save();
        res.json({ success: true });
    });

    app.get('/api/messages/:target', async (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const me = req.session.user.username, target = req.params.target;
        const filter = target === 'ALL' ? { receiver: 'ALL' } : { $or: [{ sender: me, receiver: target }, { sender: target, receiver: me }] };
        const msgs = await Message.find(filter).sort({ _id: 1 }).limit(150).lean();
        const users = await User.find({}).lean();
        const uMap = Object.fromEntries(users.map(u => [u.username, u]));
        res.json(msgs.map(m => ({ ...m, id: m._id.toString(), avatar: uMap[m.sender]?.avatar || DEFAULT_AVATAR, role: uMap[m.sender]?.role || 'user' })));
    });

    app.get('/api/posts', async (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const me = req.session.user.username;
        const posts = await Post.find({}).sort({ _id: -1 }).limit(50).lean();
        const users = await User.find({}).lean();
        const uMap = Object.fromEntries(users.map(u => [u.username, u]));
        res.json(posts.map(p => ({
            ...p, id: p._id.toString(),
            avatar: uMap[p.username]?.avatar || DEFAULT_AVATAR,
            fullname: uMap[p.username]?.fullname || p.username,
            badge: getVipBadge(uMap[p.username]?.role, uMap[p.username]?.game_points || 0),
            likeCount: (p.likes || []).length,
            isLiked: (p.likes || []).includes(me),
            comments: (p.comments || []).map(c => ({ ...c, id: c._id.toString(), avatar: uMap[c.username]?.avatar || DEFAULT_AVATAR, role: uMap[c.username]?.role }))
        })));
    });

    app.post('/api/posts', async (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        await Post.create({ username: req.session.user.username, content: req.body.content, image_url: req.body.imageUrl || null, shared_from: req.body.sharedFrom || null });
        io.emit('reload_feed');
        res.json({ success: true });
    });

    app.post('/api/posts/:id/like', async (req, res) => {
        if (!req.session.user) return res.status(401).json({ error: 'Chưa đăng nhập' });
        const post = await Post.findById(req.params.id), me = req.session.user.username;
        if (post) {
            post.likes = post.likes.includes(me) ? post.likes.filter(u => u !== me) : [...post.likes, me];
            await post.save();
            io.emit('reload_feed');
        }
        res.json({ success: true });
    });

    app.post('/api/posts/:id/comment', async (req, res) => {
        if (!req.session.user || !req.body.content) return res.status(400).json({ error: 'Lỗi' });
        await Post.findByIdAndUpdate(req.params.id, { $push: { comments: { username: req.session.user.username, content: req.body.content } } });
        io.emit('reload_feed');
        res.json({ success: true });
    });

    const isAdmin = (req, res, next) => (req.session.user && req.session.user.role === 'admin') ? next() : res.status(403).json({ error: 'Cấm' });
    app.get('/api/admin/users', isAdmin, async (req, res) => {
        const users = await User.find({}).lean();
        res.json(users.map((u, i) => ({ ...u, id: u._id.toString(), stt: i + 1 })));
    });
    app.post('/api/admin/ban', isAdmin, async (req, res) => {
        const { userId, banStatus, reason, hours } = req.body;
        const banUntil = (banStatus && Number(hours) > 0) ? (Date.now() + Number(hours) * 3600000) : 0;
        const u = await User.findByIdAndUpdate(userId, { is_banned: !!banStatus, ban_reason: reason || '', ban_until: banUntil });
        if (banStatus && u) {
            const targetSocket = app.get('userSockets').get(u.username);
            if (targetSocket) io.to(targetSocket).emit('force_logout', `🚫 Tài khoản bị khóa!\n• Lý do: ${reason || 'Vi phạm'}`);
        }
        res.json({ success: true });
    });
    app.delete('/api/admin/user/:id', isAdmin, async (req, res) => {
        const u = await User.findById(req.params.id);
        if (u && u.role !== 'admin') {
            await User.deleteOne({ _id: req.params.id });
            await Message.deleteMany({ $or: [{ sender: u.username }, { receiver: u.username }] });
            await Post.deleteMany({ username: u.username });
            const targetSocket = app.get('userSockets').get(u.username);
            if (targetSocket) io.to(targetSocket).emit('force_logout', '🚫 Tài khoản của bạn đã bị Admin xóa vĩnh viễn!');
            io.emit('reload_all');
        }
        res.json({ success: true });
    });
    app.post('/api/admin/reset-password', isAdmin, async (req, res) => {
        const hashed = await bcrypt.hash(req.body.newPassword, 10);
        await User.findByIdAndUpdate(req.body.userId, { password: hashed });
        res.json({ success: true });
    });
    app.delete('/api/admin/clear-images', isAdmin, async (req, res) => {
        fs.readdir('./uploads', (e, f) => { if (!e) for (const x of f) fs.unlinkSync(path.join('./uploads', x)); });
        await Message.updateMany({}, { image_url: null });
        await Post.updateMany({}, { image_url: null });
        io.emit('reload_all');
        res.json({ success: true });
    });
    app.delete('/api/admin/message/:id', isAdmin, async (req, res) => { await Message.findByIdAndDelete(req.params.id); io.emit('delete_message', req.params.id); res.json({ success: true }); });
    app.delete('/api/admin/post/:id', isAdmin, async (req, res) => { await Post.findByIdAndDelete(req.params.id); io.emit('reload_feed'); res.json({ success: true }); });
    app.delete('/api/admin/comment/:id', isAdmin, async (req, res) => { await Post.updateOne({ 'comments._id': req.params.id }, { $pull: { comments: { _id: req.params.id } } }); io.emit('reload_feed'); res.json({ success: true }); });
};
