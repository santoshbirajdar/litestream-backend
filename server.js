const express = require('express');
const cors = require('cors');
const multer = require('multer');
const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { Server } = require('socket.io');

// Configuration
const app = express();
const PORT = 3001;

// Create HTTP server and Socket.io instance
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*", // Allow all origins for prototype
        methods: ["GET", "POST"]
    }
});

// Middleware
app.use(cors());
app.use(express.static('public'));

// Ensure upload directories exist
const uploadDir = path.join(__dirname, 'public/uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

// Multer setup (Generic for Video AND PDFs)
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const cleanName = Date.now() + '-' + file.originalname.replace(/\s+/g, '_');
        cb(null, cleanName);
    }
});
const upload = multer({ storage: storage });

// --- SOCKET.IO REAL-TIME LOGIC ---
io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    // Handle Whiteboard Drawing Events
    socket.on('draw', (data) => {
        // Broadcast drawing data to everyone else (students)
        socket.broadcast.emit('draw', data);
    });

    // Handle Clear Board
    socket.on('clear_board', () => {
        io.emit('clear_board');
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
    });
});

// --- PROCESSING LOGIC ---
const generateLowBandwidthVideo = (inputPath, outputPath) => {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .output(outputPath)
            .videoCodec('libx264')
            .size('426x240')
            .fps(15)
            .videoBitrate('100k')
            .audioCodec('aac')
            .audioBitrate('48k')
            .on('end', () => resolve(outputPath))
            .on('error', (err) => reject(err))
            .run();
    });
};

const extractAudio = (inputPath, outputPath) => {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .output(outputPath)
            .noVideo()
            .audioCodec('libmp3lame')
            .audioBitrate('32k')
            .on('end', () => resolve(outputPath))
            .on('error', (err) => reject(err))
            .run();
    });
};

// --- ROUTES ---

// Unified Upload Endpoint (Handles Video & PDF)
app.post('/upload', upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const inputPath = req.file.path;
    const filename = req.file.filename;
    const baseName = path.parse(filename).name;
    const ext = path.parse(filename).ext.toLowerCase();

    // If it's a PDF or PPT, just return the link immediately (no processing needed)
    if (ext === '.pdf' || ext === '.ppt' || ext === '.pptx') {
        return res.json({
            status: 'success',
            type: 'document',
            url: `http://localhost:${PORT}/uploads/${filename}`,
            filename: file.originalname,
            stats: { originalSize: (req.file.size / 1024 / 1024).toFixed(2) + ' MB' }
        });
    }

    // If Video, process it
    const lowBwFilename = `${baseName}_lowbw.mp4`;
    const audioFilename = `${baseName}_audio.mp3`;
    const lowBwPath = path.join(uploadDir, lowBwFilename);
    const audioPath = path.join(uploadDir, audioFilename);

    try {
        console.log(`Processing started for ${filename}...`);
        await Promise.all([
            generateLowBandwidthVideo(inputPath, lowBwPath),
            extractAudio(inputPath, audioPath)
        ]);
        console.log(`Processing complete for ${filename}`);

        res.json({
            status: 'success',
            type: 'video',
            original: `http://localhost:${PORT}/uploads/${filename}`,
            lowBandwidth: `http://localhost:${PORT}/uploads/${lowBwFilename}`,
            audioOnly: `http://localhost:${PORT}/uploads/${audioFilename}`,
            stats: { message: "Optimization Complete" }
        });

    } catch (error) {
        console.error("Processing Error:", error);
        res.status(500).json({ error: 'Processing failed' });
    }
});

// Start Server (Note: using server.listen instead of app.listen for Socket.io)
server.listen(PORT, () => {
    console.log(`LiteStream Backend running on http://localhost:${PORT}`);
});