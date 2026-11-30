const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const MONGO_URI = 'mongodb+srv://admin:chimcanhcut123@admin.qilql4o.mongodb.net/chimcanhcut?retryWrites=true&w=majority';
const DEFAULT_AVATAR = "data:image/svg+xml;utf8,<svg xmlns='http://w3.org' viewBox='0 0 100 100'><circle cx='50' cy='50' r='50' fill='%23e0f2fe'/><ellipse cx='50' cy='58' rx='26' ry='32' fill='%231e293b'/><ellipse cx='50' cy='62' rx='18' ry='24' fill='%23ffffff'/><circle cx='50' cy='32' r='18' fill='%231e293b'/><circle cx='44' cy='29' r='3' fill='%23ffffff'/><circle cx='56' cy='29' r='3' fill='%23ffffff'/><polygon points='45,35 55,35 50,42' fill='%23f59e0b'/><ellipse cx='38' cy='88' rx='8' ry='4' fill='%23f59e0b'/><ellipse cx='62' cy='88' rx='8' ry='4' fill='%23f59e0b'/></svg>";

const userSchema = new mongoose.Schema({
    username: { type: String, unique: true, required: true },
    password: String,
    role: { type: String, default: 'user' },
    avatar: { type: String, default: DEFAULT_AVATAR },
    fullname: { type: String, default: '' },
    gender: { type: String, default: 'Khác' },
    phone: { type: String, default: '' },
    birthday: { type: String, default: '' },
    hide_birthday: { type: Boolean, default: false },
    bio: { type: String, default: '' },
    game_points: { type: Number, default: 0 },
    is_banned: { type: Boolean, default: false },
    ban_reason: { type: String, default: '' },
    ban_until: { type: Number, default: 0 }
});

const messageSchema = new mongoose.Schema({
    sender: String,
    receiver: { type: String, default: 'ALL' },
    content: String,
    image_url: { type: String, default: null },
    timestamp: { type: Date, default: Date.now }
});

const postSchema = new mongoose.Schema({
    username: String,
    content: String,
    image_url: { type: String, default: null },
    shared_from: { type: String, default: null },
    likes: [String],
    comments: [{
        username: String,
        content: String,
        timestamp: { type: Date, default: Date.now }
    }],
    timestamp: { type: Date, default: Date.now }
});

const User = mongoose.model('User', userSchema);
const Message = mongoose.model('Message', messageSchema);
const Post = mongoose.model('Post', postSchema);

async function connectDB() {
    await mongoose.connect(MONGO_URI);
    console.log('✅ Đã kết nối MongoDB Atlas thành công!');
    await User.updateMany(
        { avatar: { $regex: 'flaticon' } },
        { avatar: DEFAULT_AVATAR }
    );
    const adminExists = await User.findOne({ username: 'admin' });
    if (!adminExists) {
        const hashedPassword = await bcrypt.hash('123456', 10);
        await User.create({
            username: 'admin',
            password: hashedPassword,
            role: 'admin',
            fullname: 'Admin Tối Thượng'
        });
    }
}

module.exports = { connectDB, User, Message, Post, DEFAULT_AVATAR };
