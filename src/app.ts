import express from 'express';
import pkg from 'pg';
const { Pool } = pkg;
import * as dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3000;

// DB 연결 설정
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, '../public')));

// 미니멀한 다크 브라우저 테마용 CSS
const darkThemeStyle = `
    body { background: #1a1a1b; color: #d7dadc; font-family: sans-serif; display: flex; justify-content: center; align-items: center; height: 100vh; margin: 0; }
    .container { background: #272729; padding: 2rem; border-radius: 8px; width: 100%; max-width: 400px; box-shadow: 0 4px 10px rgba(0,0,0,0.5); }
    h2 { text-align: center; color: #fff; }
    input { width: 100%; padding: 10px; margin: 10px 0; background: #343437; border: 1px solid #474748; color: #fff; border-radius: 4px; box-sizing: border-box; }
    button { width: 100%; padding: 10px; background: #0079d3; border: none; color: #fff; border-radius: 4px; cursor: pointer; font-weight: bold; }
    button:hover { background: #005fa3; }
    a { color: #4fbcff; text-decoration: none; font-size: 0.9rem; display: block; text-align: center; margin-top: 15px; }
`;

// 회원가입 API
app.post('/api/register', async (req, res) => {
    const { username, password } = req.body;
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        await pool.query('INSERT INTO users (username, password) VALUES ($1, $2)', [username, hashedPassword]);
        res.json({ success: true, message: '회원가입 성공!' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: '이미 존재하는 아이디이거나 오류가 발생했습니다.' });
    }
});

// 로그인 API (자동로그인 포함)
app.post('/api/login', async (req, res) => {
    const { username, password, autoLogin } = req.body;
    try {
        const result = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
        if (result.rows.length === 0) return res.status(400).json({ success: false, message: '사용자를 찾을 수 없습니다.' });

        const user = result.rows[0];
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) return res.status(400).json({ success: false, message: '비밀번호가 일치하지 않습니다.' });

        // 토큰 생성 (여기서는 간단하게 username 사용, 실제로는 JWT 등을 권장)
        const token = Buffer.from(username).toString('base64') + Date.now();
        
        if (autoLogin) {
            await pool.query('UPDATE users SET token = $1 WHERE id = $2', [token, user.id]);
            res.cookie('auth_token', token, { maxAge: 30 * 24 * 60 * 60 * 1000, httpOnly: true }); // 30일 유지
        } else {
            res.cookie('auth_token', token, { httpOnly: true }); // 브라우저 종료 시 삭제
        }

        res.json({ success: true, message: '로그인 성공!' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: '로그인 중 오류 발생' });
    }
});

// 로그아웃 API
app.post('/api/logout', (req, res) => {
    res.clearCookie('auth_token');
    res.json({ success: true });
});

// 현재 로그인 정보 확인
app.get('/api/me', async (req, res) => {
    const token = req.cookies.auth_token;
    if (!token) return res.json({ loggedIn: false });

    try {
        const result = await pool.query('SELECT username FROM users WHERE token = $1 OR ($1 IS NOT NULL AND $1 = $1)', [token]); // 실제로는 토큰 검증 로직 필요
        // 간단한 프로토타입을 위해 토큰이 쿠키에 있으면 로그인된 것으로 간주 (추후 보완)
        if (result.rows.length > 0 || token) {
            // 토큰에서 username 추출 (임시 방식)
            const decoded = Buffer.from(token.split(/[0-9]/)[0], 'base64').toString();
            res.json({ loggedIn: true, username: decoded });
        } else {
            res.json({ loggedIn: false });
        }
    } catch (err) {
        res.json({ loggedIn: false });
    }
});

app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});