console.log('🎬 VIEWER.JS v6.0 - SEPARATED CAMERA & VIDEO RENDERING');

const socket = io();
let isCameraActive = false;
let isVideoActive = false;
let cameraFrameCount = 0;
let videoFrameCount = 0;
let cameraStartTime = performance.now();
let videoStartTime = performance.now();

// Video timer variables
let videoTimerSeconds = 0;
let videoTimerInterval = null;
let isTimerRunning = false;

// Canvas elements - TÁCH RIÊNG
let cameraCanvas, cameraCtx;  // Canvas cho CAMERA trực tiếp
let videoCanvas, videoCtx;     // Canvas cho VIDEO FILE
let currentCameraFrameId = 0;
let currentVideoFrameId = 0;

socket.on('connect', () => {
    console.log('✅ Socket connected:', socket.id);
    document.getElementById('connectionStatus').innerHTML = '<span class="status-connected">🟢 Đã kết nối</span>';
    
    socket.emit('userOnline', {
        userId: 'viewer_' + socket.id,
        username: 'Viewer',
        role: 'player'
    });
    
    initCanvases();
    startVideoTimer();
});

socket.on('disconnect', () => {
    console.log('⚠️ Socket disconnected');
    document.getElementById('connectionStatus').innerHTML = '<span class="status-disconnected">🔴 Mất kết nối</span>';
    pauseVideoTimer();
});

socket.on('reconnect', () => {
    console.log('🔄 Socket reconnected');
    socket.emit('userOnline', {
        userId: 'viewer_' + socket.id,
        username: 'Viewer',
        role: 'player'
    });
    startVideoTimer();
});

function initCanvases() {
    const videoWrappers = document.querySelectorAll('.video-box .video-wrapper');
    const cameraWrapper = videoWrappers[0];  // Wrapper cho CAMERA
    const videoWrapper = videoWrappers[1];   // Wrapper cho VIDEO FILE
    
    // Canvas cho CAMERA trực tiếp
    if (!cameraCanvas && cameraWrapper) {
        cameraCanvas = document.createElement('canvas');
        cameraCanvas.id = 'cameraCanvas';
        cameraCanvas.style.display = 'none';
        cameraCanvas.style.position = 'absolute';
        cameraCanvas.style.top = '50%';
        cameraCanvas.style.left = '50%';
        cameraCanvas.style.maxWidth = '100%';
        cameraCanvas.style.maxHeight = '100%';
        cameraCanvas.style.objectFit = 'cover';
        cameraCanvas.style.imageRendering = 'auto';
        cameraCanvas.style.willChange = 'contents';
        cameraCanvas.style.backfaceVisibility = 'hidden';
        cameraCanvas.style.transform = 'translate(-50%, -50%) translateZ(0)';
        
        cameraCtx = cameraCanvas.getContext('2d', {
            alpha: false,
            desynchronized: true,
            willReadFrequently: false
        });
        
        cameraWrapper.appendChild(cameraCanvas);
    }
    
    // Canvas cho VIDEO FILE
    if (!videoCanvas && videoWrapper) {
        videoCanvas = document.createElement('canvas');
        videoCanvas.id = 'videoCanvas';
        videoCanvas.style.display = 'none';
        videoCanvas.style.position = 'absolute';
        videoCanvas.style.top = '50%';
        videoCanvas.style.left = '50%';
        videoCanvas.style.width = '100%';
        videoCanvas.style.height = '100%';
        videoCanvas.style.maxWidth = '100%';
        videoCanvas.style.maxHeight = '100%';
        videoCanvas.style.objectFit = 'contain';
        videoCanvas.style.imageRendering = 'auto';
        videoCanvas.style.willChange = 'contents';
        videoCanvas.style.backfaceVisibility = 'hidden';
        videoCanvas.style.transform = 'translate(-50%, -50%) translateZ(0)';
        
        videoCtx = videoCanvas.getContext('2d', {
            alpha: false,
            desynchronized: true,
            willReadFrequently: false
        });
        
        videoWrapper.appendChild(videoCanvas);
    }
    
    console.log('✅ Canvas initialized - CAMERA & VIDEO separated!');
}

let lastCameraWidth = 0;
let lastCameraHeight = 0;
let lastVideoWidth = 0;
let lastVideoHeight = 0;
let freezePixelTopPosition = 800; // Vị trí pixel chia màn hình TRÊN (mặc định 800px = toàn bộ video chạy)
let frozenCameraFrame = null;
let isCameraFrozen = false;
let lastCameraLiveFrame = null;

// Render CAMERA frame (isVideoFile = false)
function renderCameraFrame(frameData) {
    const frameId = ++currentCameraFrameId;
    const img = new Image();
    
    img.onload = () => {
        if (frameId !== currentCameraFrameId) return;
        
        if (!cameraCanvas) {
            initCanvases();
        }
        
        // Chỉ resize khi kích thước thay đổi
        if (lastCameraWidth !== img.width || lastCameraHeight !== img.height) {
            cameraCanvas.width = img.width;
            cameraCanvas.height = img.height;
            lastCameraWidth = img.width;
            lastCameraHeight = img.height;
            console.log(`📐 Camera: ${img.width}x${img.height}`);
        }
        
        cameraCtx.imageSmoothingEnabled = false;
        
        // Xử lý đứng hình cho camera (nếu đang đóng cửa)
        if (isCameraFrozen && frozenCameraFrame) {
            // Tính tỷ lệ % dựa trên slider (0-800px)
            const freezePercentage = (freezePixelTopPosition / 800) * 100;
            
            // Áp dụng tỷ lệ % vào height thực tế của canvas (CHIỀU DỌC - từ trên xuống)
            const freezeStartY = Math.floor((img.height * freezePercentage) / 100);
            const freezeHeight = img.height - freezeStartY;
            
            // Vẽ phần phía TRÊN (vẫn chạy camera bình thường)
            if (freezeStartY > 0) {
                cameraCtx.drawImage(img, 0, 0, img.width, freezeStartY, 0, 0, img.width, freezeStartY);
            }
            
            // Vẽ phần phía DƯỚI (đứng hình - sử dụng frozen frame)
            if (freezeHeight > 0) {
                cameraCtx.drawImage(frozenCameraFrame, 0, freezeStartY, frozenCameraFrame.width, freezeHeight, 0, freezeStartY, img.width, freezeHeight);
            }
        } else {
            // Vẽ toàn bộ màn hình bình thường
            cameraCtx.drawImage(img, 0, 0);
        }
        
        lastCameraLiveFrame = img;
        
        cameraFrameCount++;
        if (cameraFrameCount % 90 === 0) {
            const elapsed = (performance.now() - cameraStartTime) / 1000;
            const fps = (cameraFrameCount / elapsed).toFixed(1);
            console.log(`📹 CAMERA FPS: ${fps}`);
        }
    };
    
    img.onerror = () => {
        if (frameId === currentCameraFrameId) {
            console.error('Failed to load camera frame');
        }
    };
    
    img.src = frameData;
}

// Render VIDEO FILE frame (isVideoFile = true)
function renderVideoFrame(frameData) {
    const frameId = ++currentVideoFrameId;
    const img = new Image();
    
    img.onload = () => {
        if (frameId !== currentVideoFrameId) return;
        
        if (!videoCanvas) {
            initCanvases();
        }
        
        // Chỉ resize khi kích thước thay đổi
        if (lastVideoWidth !== img.width || lastVideoHeight !== img.height) {
            videoCanvas.width = img.width;
            videoCanvas.height = img.height;
            lastVideoWidth = img.width;
            lastVideoHeight = img.height;
            // Set CSS size to fill container properly
            const container = videoCanvas.parentElement;
            if (container) {
                videoCanvas.style.width = '100%';
                videoCanvas.style.height = '100%';
                videoCanvas.style.objectFit = 'contain';
            }
            console.log(`📐 Video: ${img.width}x${img.height}`);
        }
        
        videoCtx.imageSmoothingEnabled = true;
        videoCtx.imageSmoothingQuality = 'low';
        videoCtx.drawImage(img, 0, 0);
        
        videoFrameCount++;
        if (videoFrameCount % 90 === 0) {
            const elapsed = (performance.now() - videoStartTime) / 1000;
            const fps = (videoFrameCount / elapsed).toFixed(1);
            console.log(`🎬 VIDEO FPS: ${fps}`);
        }
    };
    
    img.onerror = () => {
        if (frameId === currentVideoFrameId) {
            console.error('Failed to load video frame');
        }
    };
    
    img.src = frameData;
}

socket.on('cameraStream', (data) => {
    if (!data || !data.frame) return;
    
    const cameraPlaceholder = document.getElementById('cameraPlaceholder');
    const videoPlaceholder = document.getElementById('videoPlaceholder');
    const liveIndicator = document.getElementById('liveIndicator');
    
    if (data.isVideoFile) {
        // VIDEO FILE - hiển thị ở màn hình thứ 2
        if (!isVideoActive) {
            isVideoActive = true;
            
            if (!videoCanvas) initCanvases();
            
            videoCanvas.style.display = 'block';
            videoPlaceholder.style.display = 'none';
            videoStartTime = performance.now();
            videoFrameCount = 0;
            console.log('✅ VIDEO FILE MODE - Separated rendering!');
        }
        
        renderVideoFrame(data.frame);
        
    } else {
        // CAMERA TRỰC TIẾP - hiển thị ở màn hình thứ 1
        // Tắt video nếu đang hiển thị
        if (isVideoActive) {
            isVideoActive = false;
            if (videoCanvas) videoCanvas.style.display = 'none';
            videoPlaceholder.style.display = 'block';
            console.log('🔄 Switching from VIDEO to CAMERA');
        }
        
        if (!isCameraActive) {
            isCameraActive = true;
            
            if (!cameraCanvas) initCanvases();
            
            cameraCanvas.style.display = 'block';
            cameraPlaceholder.style.display = 'none';
            liveIndicator.style.display = 'block';
            cameraStartTime = performance.now();
            cameraFrameCount = 0;
            console.log('✅ CAMERA LIVE MODE - Separated rendering!');
        }
        
        renderCameraFrame(data.frame);
    }
});

// Biến để quản lý audio của video
let videoAudioElement = null;
let audioSyncInterval = null;

// Nhận URL video từ Admin để phát âm thanh
socket.on('videoStarted', (data) => {
    console.log('🔊 Received videoStarted:', data);
    
    // Tạo hoặc sử dụng lại audio element
    if (!videoAudioElement) {
        videoAudioElement = document.createElement('video');
        videoAudioElement.style.display = 'none';
        videoAudioElement.crossOrigin = 'anonymous';
        document.body.appendChild(videoAudioElement);
        console.log('✅ Created hidden video element for audio');
    }
    
    // Set URL và phát audio
    videoAudioElement.src = data.videoUrl;
    videoAudioElement.currentTime = data.currentTime || 0;
    videoAudioElement.loop = true;
    
    videoAudioElement.play().then(() => {
        console.log('🔊 Video audio is playing!');
    }).catch(err => {
        console.log('❌ Cannot play audio:', err);
        console.log('💡 User may need to interact with page first');
    });
});

// Dừng audio khi video dừng
socket.on('videoStopped', () => {
    console.log('🔇 Received videoStopped signal');
    
    if (videoAudioElement) {
        videoAudioElement.pause();
        videoAudioElement.currentTime = 0;
        console.log('⏹️ Video audio stopped');
    }
});

socket.on('cameraStop', () => {
    console.log('🛑 RECEIVED cameraStop event from server');
    const cameraPlaceholder = document.getElementById('cameraPlaceholder');
    const videoPlaceholder = document.getElementById('videoPlaceholder');
    const liveIndicator = document.getElementById('liveIndicator');
    
    // Dừng cả CAMERA và VIDEO
    isCameraActive = false;
    isVideoActive = false;
    currentCameraFrameId = 0;
    currentVideoFrameId = 0;
    
    if (cameraCanvas) cameraCanvas.style.display = 'none';
    if (videoCanvas) videoCanvas.style.display = 'none';
    
    cameraPlaceholder.style.display = 'block';
    videoPlaceholder.style.display = 'block';
    liveIndicator.style.display = 'none';
    
    // Dừng audio nếu đang phát
    if (videoAudioElement) {
        videoAudioElement.pause();
        videoAudioElement.currentTime = 0;
        console.log('⏹️ Video audio stopped (camera stop)');
    }
    
    cameraPlaceholder.innerHTML = '<p style="color: white;">📡 Trang mạng trực tiếp bị gián đoạn<br>xin vui lòng chờ<span class="blinking-dots">...</span></p>';
    videoPlaceholder.innerHTML = '<p style="color: white;">📡 Trang mạng trực tiếp bị gián đoạn<br>xin vui lòng chờ<span class="blinking-dots">...</span></p>';
    
    console.log('⏸️ All streams stopped - placeholder displayed');
});

socket.on('updateFreezePixelTop', (data) => {
    if (data && data.pixel !== undefined) {
        freezePixelTopPosition = data.pixel;
        const percentage = ((freezePixelTopPosition / 800) * 100).toFixed(1);
        console.log(`📸 Nhận cập nhật vị trí đứng hình VIDEO TRÊN từ Admin: ${freezePixelTopPosition}px (${percentage}%)`);
    }
});

socket.on('bettingPhase', (data) => {
    if (!data.isBetting) {
        // Ngưng cửa - Đứng hình camera
        isCameraFrozen = true;
        if (lastCameraLiveFrame) {
            frozenCameraFrame = lastCameraLiveFrame;
            console.log(`❄️ Camera đứng hình - Vị trí chia: ${freezePixelTopPosition}px từ trái`);
        }
    } else {
        // Mở cửa - Thả camera chạy bình thường
        isCameraFrozen = false;
        frozenCameraFrame = null;
        console.log('✅ Camera thả ra - Video chạy bình thường');
    }
});

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        if (socket && !socket.connected) {
            console.log('🔄 Reconnecting...');
            socket.connect();
        }
    }
});

// Video timer functions
function startVideoTimer() {
    if (isTimerRunning) {
        console.log('⏱️ Timer already running, skipping...');
        return;
    }
    
    isTimerRunning = true;
    const timerEl = document.getElementById('videoTimer');
    if (timerEl) {
        timerEl.classList.remove('paused');
    }
    
    videoTimerInterval = setInterval(() => {
        videoTimerSeconds++;
        updateTimerDisplay();
        triggerGlowEffect();
    }, 1000);
    
    console.log('⏱️ Video timer started - Glow effect enabled');
}

function pauseVideoTimer() {
    if (!isTimerRunning) return;
    
    isTimerRunning = false;
    if (videoTimerInterval) {
        clearInterval(videoTimerInterval);
        videoTimerInterval = null;
    }
    
    const timerEl = document.getElementById('videoTimer');
    if (timerEl) {
        timerEl.classList.add('paused');
        timerEl.classList.remove('glow');
    }
    
    console.log('⏸️ Video timer paused - Glow effect stopped');
}

function updateTimerDisplay() {
    const minutes = Math.floor(videoTimerSeconds / 60);
    const seconds = videoTimerSeconds % 60;
    const timeStr = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    const timerEl = document.getElementById('videoTimer');
    if (timerEl) {
        timerEl.textContent = timeStr;
    }
}

function triggerGlowEffect() {
    const timerEl = document.getElementById('videoTimer');
    if (!timerEl) return;
    
    // Remove glow class
    timerEl.classList.remove('glow');
    
    // Force browser reflow to restart animation
    void timerEl.offsetWidth;
    
    // Add glow class again
    timerEl.classList.add('glow');
    
    // Remove glow class after animation completes
    setTimeout(() => {
        timerEl.classList.remove('glow');
    }, 400);
}

console.log('✅ Viewer ready - CAMERA & VIDEO SEPARATED!');
