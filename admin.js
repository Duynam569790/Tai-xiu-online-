const socket = io();
let currentUser = null;
let sessionId = null;
let cameraStream = null;
let timerInterval = null;
let timeLeft = 0;
let isAutoMode = false;
let currentPhase = 'waiting';
let zoomLevel = 1;
let videoFile = null;
let videoFiles = [];
let currentVideoIndex = -1;
let videoInterval = null;
let isVideoPlaying = false;
let translateX = 0;
let translateY = 0;
let wakeLock = null;
let heartbeatInterval = null;
let isSeeking = false;
let seekTimeout = null;
let isPreviewMode = false;
let videoTimeOffset = 0;
let savedVideoTime = 0;
let realTimePosition = 0;
let previewZoomLevel = 1;
let previewTranslateX = 0;
let previewTranslateY = 0;
let previewDragData = { isDragging: false, startX: 0, startY: 0, currentX: 0, currentY: 0 };
let videoTimeUpdateInterval = null;
let autoCloseTimer = null;
let autoCloseCountdown = 0;
let isManuallyPaused = false;
let isPlayerVideoControlLocked = true;
let autoScrollEnabled = false; // TẮT auto scroll - KHÔNG cuộn màn hình
let autoScrollTimeout = null;
let lastScrolledMarkerId = null;
let adminSelectedResult = null;
let autoControlIntensity = 0; // 0=TẮT, 1=30%, 2=40%, 3=100%
let currentBetSummary = null;
let isResultLocked = false; // Biến theo dõi đã chọn kết quả chưa
let lastOpenBettingTime = 0; // Thời điểm mở cửa gần nhất (để tránh đóng cửa ngay)
let freezePixelPosition = 800; // Vị trí pixel chia màn hình CHÍNH (mặc định 800px = toàn bộ video chạy)
let freezePixelTopPosition = 800; // Vị trí pixel chia màn hình TRÊN (mặc định 800px = toàn bộ video chạy)
let isPlaylistMode = true; // Chế độ phát liên tục - BẬT mặc định

// 🎵 PLAYLIST MODE - Phát liên tục các video
function togglePlaylistMode() {
    isPlaylistMode = !isPlaylistMode;
    const btn = document.getElementById('playlistModeBtn');
    const statusEl = document.getElementById('playlistStatus');
    
    if (btn) {
        if (isPlaylistMode) {
            btn.textContent = 'BẬT';
            btn.style.background = '#4CAF50';
        } else {
            btn.textContent = 'TẮT';
            btn.style.background = '#f44336';
        }
    }
    
    if (statusEl) {
        statusEl.style.display = isPlaylistMode ? 'block' : 'none';
    }
    
    localStorage.setItem('isPlaylistMode', isPlaylistMode);
    console.log(`🎵 Chế độ phát liên tục: ${isPlaylistMode ? 'BẬT' : 'TẮT'}`);
    hapticFeedback(20);
}

function playNextVideo() {
    if (videoFiles.length === 0) {
        console.log('❌ Không có video trong danh sách');
        return;
    }
    
    const nextIndex = (currentVideoIndex + 1) % videoFiles.length;
    console.log(`⏭️ Chuyển sang video tiếp theo: ${nextIndex + 1}/${videoFiles.length}`);
    
    // Lưu trạng thái phát video trước khi chuyển
    const wasPlaying = isVideoPlaying;
    
    selectVideo(nextIndex);
    
    // Luôn phát video tiếp theo trong playlist mode hoặc nếu đang phát
    if (isPlaylistMode || wasPlaying) {
        isVideoPlaying = true; // Đảm bảo trạng thái đúng
        setTimeout(() => {
            startVideoImmediate();
        }, 200);
    }
    
    hapticFeedback(15);
}

function playPreviousVideo() {
    if (videoFiles.length === 0) {
        console.log('❌ Không có video trong danh sách');
        return;
    }
    
    const prevIndex = currentVideoIndex <= 0 ? videoFiles.length - 1 : currentVideoIndex - 1;
    console.log(`⏮️ Chuyển về video trước: ${prevIndex + 1}/${videoFiles.length}`);
    
    // Lưu trạng thái phát video trước khi chuyển
    const wasPlaying = isVideoPlaying;
    
    selectVideo(prevIndex);
    
    // Luôn phát video trong playlist mode hoặc nếu đang phát
    if (isPlaylistMode || wasPlaying) {
        isVideoPlaying = true; // Đảm bảo trạng thái đúng
        setTimeout(() => {
            startVideoImmediate();
        }, 200);
    }
    
    hapticFeedback(15);
}

function shufflePlaylist() {
    if (videoFiles.length <= 1) {
        console.log('❌ Cần ít nhất 2 video để trộn');
        return;
    }
    
    // Lưu trạng thái phát video trước khi trộn
    const wasPlaying = isVideoPlaying;
    
    // Fisher-Yates shuffle algorithm
    for (let i = videoFiles.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [videoFiles[i], videoFiles[j]] = [videoFiles[j], videoFiles[i]];
    }
    
    currentVideoIndex = 0;
    updateVideoLibraryDisplay();
    
    console.log('🔀 Đã trộn ngẫu nhiên danh sách video');
    hapticFeedback(30);
    
    // Tự động phát video đầu tiên sau khi trộn nếu playlist mode hoặc đang phát
    if (isPlaylistMode || wasPlaying) {
        selectVideo(0);
        isVideoPlaying = true;
        setTimeout(() => {
            startVideoImmediate();
        }, 200);
    }
}

function initPlaylistMode() {
    const saved = localStorage.getItem('isPlaylistMode');
    if (saved !== null) {
        isPlaylistMode = saved === 'true';
    }
    
    const btn = document.getElementById('playlistModeBtn');
    const statusEl = document.getElementById('playlistStatus');
    
    if (btn) {
        if (isPlaylistMode) {
            btn.textContent = 'BẬT';
            btn.style.background = '#4CAF50';
        } else {
            btn.textContent = 'TẮT';
            btn.style.background = '#f44336';
        }
    }
    
    if (statusEl) {
        statusEl.style.display = isPlaylistMode ? 'block' : 'none';
    }
}

// ☁️ PHÁT VIDEO TỪ CLOUDFLARE STREAM
function playVideoFromCloudflareStream() {
    const urlInput = document.getElementById('cloudflareStreamUrl');
    const url = urlInput ? urlInput.value.trim() : '';
    
    if (!url) {
        alert('❌ Vui lòng nhập URL Cloudflare Stream!');
        return;
    }
    
    // Kiểm tra URL hợp lệ
    if (!url.includes('cloudflarestream.com')) {
        alert('❌ URL không phải từ Cloudflare Stream!\n\nVí dụ: https://customer-xxx.cloudflarestream.com/xxxxx/watch');
        return;
    }
    
    console.log(`☁️ Đang chuẩn bị phát từ Cloudflare Stream: ${url}`);
    hapticFeedback(30);
    
    // Thêm vào danh sách video
    const videoEntry = {
        name: `Cloudflare Stream - ${new Date().toLocaleTimeString('vi-VN')}`,
        url: url,
        isServerVideo: false,
        isCloudflareStream: true,
        addedAt: Date.now()
    };
    
    videoFiles.push(videoEntry);
    updateVideoLibraryDisplay();
    
    // Chọn và phát video ngay
    const newIndex = videoFiles.length - 1;
    selectVideo(newIndex);
    
    isVideoPlaying = true;
    setTimeout(() => {
        startVideoImmediate();
        console.log(`☁️ Đã bắt đầu phát Cloudflare Stream!`);
    }, 100);
    
    // Xóa input
    urlInput.value = '';
    alert(`☁️ ĐÃ THÊM CLOUDFLARE STREAM!\n\n✅ Video đang phát - Bấm để mở panel điều khiển`);
}

// 🔴 PHÁT TRỰC TIẾP - Hỗ trợ LVPR, HLS, MP4 URLs
function playDirectStream() {
    const urlInput = document.getElementById('directStreamUrl');
    const url = urlInput ? urlInput.value.trim() : '';
    
    if (!url) {
        alert('❌ Vui lòng nhập URL streaming!');
        return;
    }
    
    // Kiểm tra URL hợp lệ
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
        alert('❌ URL phải bắt đầu với http:// hoặc https://');
        return;
    }
    
    console.log(`🔴 Đang chuẩn bị phát trực tiếp: ${url}`);
    hapticFeedback(30);
    
    // Thêm vào danh sách video
    const videoEntry = {
        name: `Phát Trực Tiếp - ${new Date().toLocaleTimeString('vi-VN')}`,
        url: url,
        isServerVideo: false,
        isDirectStream: true,
        addedAt: Date.now()
    };
    
    videoFiles.push(videoEntry);
    updateVideoLibraryDisplay();
    
    // Chọn và phát video ngay
    const newIndex = videoFiles.length - 1;
    selectVideo(newIndex);
    
    isVideoPlaying = true;
    setTimeout(() => {
        startVideoImmediate();
        console.log(`🔴 Đã bắt đầu phát trực tiếp!`);
    }, 100);
    
    // Xóa input
    urlInput.value = '';
    alert(`🔴 ĐÃ THÊM STREAM TRỰC TIẾP!\n\n✅ Video đang phát - Bấm để mở panel điều khiển`);
}

// ⚡ PHÁT VIDEO TỪ MÁY - SIÊU NHANH (Không cần upload)
function playLocalVideosInstant(event) {
    const files = event.target.files;
    if (!files || files.length === 0) {
        console.log('❌ Chưa chọn file nào');
        return;
    }
    
    console.log(`⚡ Đang chuẩn bị ${files.length} video từ máy (SIÊU NHANH - Không upload)...`);
    hapticFeedback(30);
    
    // Đếm số video mới được thêm
    let addedCount = 0;
    
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        
        // Kiểm tra xem có phải file video không
        if (!file.type.startsWith('video/')) {
            console.log(`⚠️ Bỏ qua file không phải video: ${file.name}`);
            continue;
        }
        
        // Tạo blob URL để phát ngay lập tức
        const blobUrl = URL.createObjectURL(file);
        
        // Thêm vào danh sách video
        const videoEntry = {
            name: file.name,
            url: blobUrl,
            isServerVideo: false, // Đánh dấu là video local (không có trên server)
            isLocalVideo: true,
            size: file.size,
            addedAt: Date.now()
        };
        
        videoFiles.push(videoEntry);
        addedCount++;
        
        console.log(`⚡ Đã thêm video local: ${file.name} (${formatFileSize(file.size)})`);
    }
    
    if (addedCount > 0) {
        // Cập nhật giao diện
        updateVideoLibraryDisplay();
        
        // Chọn và phát video mới nhất được thêm
        const newVideoIndex = videoFiles.length - addedCount;
        selectVideo(newVideoIndex);
        
        // Tự động phát video ngay lập tức
        isVideoPlaying = true;
        setTimeout(() => {
            startVideoImmediate();
            console.log(`🚀 Đã bắt đầu phát video từ máy NGAY LẬP TỨC!`);
        }, 100);
        
        // Hiển thị thông báo
        alert(`⚡ ĐÃ THÊM ${addedCount} VIDEO TỪ MÁY!\n\n✅ Video đang phát NGAY - Không cần chờ upload!\n\n⚠️ Lưu ý: Video local chỉ có hình, không có âm thanh cho Player.\nĐể có âm thanh, hãy upload video lên server.`);
    }
    
    // Reset input để có thể chọn lại file giống nhau
    event.target.value = '';
}

// Hàm format kích thước file
function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// 🔄 Hàm đồng bộ thời gian video cho tất cả Players
function syncVideoTimeToPlayers(currentTime) {
    if (!isVideoPlaying) return; // Chỉ sync khi video đang chạy
    
    socket.emit('videoTimeSync', { currentTime: currentTime });
    console.log(`🔄 Đã đồng bộ thời gian video: ${currentTime.toFixed(2)}s`);
}

function formatMoney(amount) {
    return amount.toLocaleString('vi-VN');
}

function hapticFeedback(duration = 15) {
    if ('vibrate' in navigator) {
        try {
            navigator.vibrate(duration);
            console.log(`📳 Rung ${duration}ms`);
        } catch (e) {
            console.log('⚠️ Vibration không hỗ trợ:', e);
        }
    } else {
        console.log('⚠️ Thiết bị không hỗ trợ rung');
    }
}

function startPreviewTimeUpdate() {
    if (videoTimeUpdateInterval) {
        clearInterval(videoTimeUpdateInterval);
    }
    
    videoTimeUpdateInterval = setInterval(() => {
        const scrubber = document.getElementById('adminVideoScrubber');
        const timeEl = document.getElementById('previewVideoTime');
        const statusEl = document.getElementById('previewVideoStatus');
        
        if (scrubber && timeEl) {
            const currentTime = Math.floor(scrubber.currentTime);
            const duration = Math.floor(scrubber.duration);
            const currentMinutes = Math.floor(currentTime / 60);
            const currentSeconds = currentTime % 60;
            const durationMinutes = Math.floor(duration / 60);
            const durationSeconds = duration % 60;
            
            timeEl.textContent = `⏱️ ${currentMinutes}:${currentSeconds.toString().padStart(2, '0')} / ${durationMinutes}:${durationSeconds.toString().padStart(2, '0')}`;
            
            if (statusEl) {
                if (scrubber.paused) {
                    statusEl.textContent = '⏸ Đang tạm dừng';
                    statusEl.style.color = '#ffaa00';
                } else {
                    statusEl.textContent = '▶ Đang phát';
                    statusEl.style.color = '#00ff00';
                }
            }
        }
    }, 1000);
}

function stopPreviewTimeUpdate() {
    if (videoTimeUpdateInterval) {
        clearInterval(videoTimeUpdateInterval);
        videoTimeUpdateInterval = null;
    }
}

let liveVideoTimeInterval = null;
let lastVideoSecond = -1;
let videoFrozenCount = 0;

function startLiveVideoTimeUpdate() {
    if (liveVideoTimeInterval) {
        clearInterval(liveVideoTimeInterval);
    }
    
    const liveVideoEl = document.getElementById('adminVideo');
    const liveTimeDisplay = document.getElementById('liveVideoTimeDisplay');
    
    if (!liveVideoEl) return;
    
    liveTimeDisplay.style.display = 'block';
    lastVideoSecond = -1;
    videoFrozenCount = 0;
    
    const updateLiveTime = () => {
        if (liveVideoEl) {
            const current = liveVideoEl.currentTime || 0;
            const duration = liveVideoEl.duration || 0;
            
            const currentMins = Math.floor(current / 60);
            const currentSecs = Math.floor(current % 60);
            const durationMins = Math.floor(duration / 60);
            const durationSecs = Math.floor(duration % 60);
            
            const currentMinsEl = document.getElementById('currentMins');
            const currentSecsEl = document.getElementById('currentSecs');
            const durationMinsEl = document.getElementById('durationMins');
            const durationSecsEl = document.getElementById('durationSecs');
            const iconEl = document.getElementById('videoTimeIcon');
            
            if (currentMinsEl && currentSecsEl && durationMinsEl && durationSecsEl) {
                currentMinsEl.textContent = String(currentMins).padStart(2, '0');
                currentSecsEl.textContent = String(currentSecs).padStart(2, '0');
                durationMinsEl.textContent = String(durationMins).padStart(2, '0');
                durationSecsEl.textContent = String(durationSecs).padStart(2, '0');
                
                if (currentSecs !== lastVideoSecond) {
                    currentSecsEl.classList.remove('pulse-animation');
                    void currentSecsEl.offsetWidth;
                    currentSecsEl.classList.add('pulse-animation');
                    
                    if (iconEl) {
                        iconEl.classList.remove('pulse-animation');
                        void iconEl.offsetWidth;
                        iconEl.classList.add('pulse-animation');
                    }
                    
                    lastVideoSecond = currentSecs;
                    videoFrozenCount = 0;
                    liveTimeDisplay.classList.remove('video-frozen');
                } else {
                    videoFrozenCount++;
                    if (videoFrozenCount >= 4) {
                        liveTimeDisplay.classList.add('video-frozen');
                        console.warn('⚠️ Video có thể bị trục trặc - số giây ngưng chạy!');
                    }
                }
            }
        }
    };
    
    updateLiveTime();
    
    liveVideoTimeInterval = setInterval(updateLiveTime, 500);
}

function stopLiveVideoTimeUpdate() {
    if (liveVideoTimeInterval) {
        clearInterval(liveVideoTimeInterval);
        liveVideoTimeInterval = null;
    }
    
    const liveTimeDisplay = document.getElementById('liveVideoTimeDisplay');
    if (liveTimeDisplay) {
        liveTimeDisplay.style.display = 'none';
        liveTimeDisplay.classList.remove('video-frozen');
    }
    
    lastVideoSecond = -1;
    videoFrozenCount = 0;
}

function simpleEncrypt(text) {
    return btoa(encodeURIComponent(text).split('').reverse().join(''));
}

function simpleDecrypt(encoded) {
    try {
        return decodeURIComponent(atob(encoded).split('').reverse().join(''));
    } catch (e) {
        return null;
    }
}

function startHeartbeat() {
    if (heartbeatInterval) {
        clearInterval(heartbeatInterval);
    }
    heartbeatInterval = setInterval(() => {
        if (socket && socket.connected) {
            socket.emit('heartbeat');
        }
    }, 15000);
}


document.addEventListener('visibilitychange', async () => {
    const video = document.getElementById('adminCamera');
    const videoEl = document.getElementById('adminVideo');
    
    if (document.visibilityState === 'hidden') {
        console.log('📱 App went to background - keeping video running');
        
        if (cameraStream && video && !video.paused) {
            video.muted = true;
        }
        
        if (isVideoPlaying && videoEl && !videoEl.paused) {
            videoEl.muted = true;
        }
    } else if (document.visibilityState === 'visible') {
        console.log('📱 App back to foreground');
        
        if (cameraStream && video) {
            video.muted = false;
            if (video.paused) {
                try {
                    await video.play();
                    console.log('Camera resumed after visibility change');
                } catch (err) {
                    console.log('Cannot resume camera:', err);
                }
            }
        }
        
        if (isVideoPlaying && videoEl) {
            videoEl.muted = false;
            if (videoEl.paused && !isManuallyPaused) {
                try {
                    await videoEl.play();
                    console.log('Video resumed after visibility change');
                } catch (err) {
                    console.log('Cannot resume video:', err);
                }
            }
        }
        
        if (wakeLock === null && 'wakeLock' in navigator) {
            try {
                wakeLock = await navigator.wakeLock.request('screen');
                console.log('Wake Lock activated');
            } catch (err) {
                console.log('Wake Lock error:', err);
            }
        }
        
        if (socket && !socket.connected) {
            console.log('🔄 Reconnecting socket...');
            socket.connect();
        }
    }
});

window.addEventListener('load', async () => {
    const savedSessionId = localStorage.getItem('adminSessionId');
    const savedUser = localStorage.getItem('adminUser');
    
    if (savedSessionId && savedUser) {
        console.log('🔄 Restoring admin session...');
        sessionId = simpleDecrypt(savedSessionId);
        const userJson = simpleDecrypt(savedUser);
        
        if (!sessionId || !userJson) {
            localStorage.removeItem('adminSessionId');
            localStorage.removeItem('adminUser');
            return;
        }
        
        currentUser = JSON.parse(userJson);
        
        const response = await fetch(`/api/user/${currentUser.id}`, {
            headers: { 'x-session-id': sessionId }
        });
        const data = await response.json();
        
        if (data.success && data.user.role === 'admin') {
            console.log('✅ Session restored successfully');
            document.getElementById('loginModal').style.display = 'none';
            document.getElementById('adminPanel').style.display = 'block';
            document.getElementById('adminName').textContent = currentUser.username;
            
            socket.emit('userOnline', {
                userId: currentUser.id,
                username: currentUser.username,
                role: currentUser.role,
                sessionId: sessionId
            });
            
            loadStats();
            loadPendingBets();
            loadPlayers();
            loadHistory();
            loadTransactions();
            loadBettingStatus();
            loadVideosFromServer();
            loadHouseSession(); // Tải thống kê session nhà cái
            
            // Khôi phục số giây tự động ngưng cửa từ localStorage
            const savedAutoCloseSeconds = localStorage.getItem('autoCloseDelaySeconds');
            if (savedAutoCloseSeconds) {
                const delayInput = document.getElementById('autoCloseDelaySeconds');
                const delaySlider = document.getElementById('autoCloseDelaySlider');
                if (delayInput) delayInput.value = savedAutoCloseSeconds;
                if (delaySlider) delaySlider.value = savedAutoCloseSeconds;
                console.log(`✅ Đã khôi phục thời gian tự động ngưng cửa: ${savedAutoCloseSeconds} giây`);
            }
            
            setInterval(loadStats, 2000);
            
            // Camera sẽ chỉ bật khi người dùng bấm nút "BẬT CAMERA TRỰC TIẾP"
            setTimeout(() => {
                updateVideoButtonState();
                initializeFreezePercentage();
                initPlaylistMode();
                autoLoadAndPlayFirstVideo();
            }, 500);
        } else {
            console.log('❌ Session expired, clearing...');
            localStorage.removeItem('adminSessionId');
            localStorage.removeItem('adminUser');
            sessionId = null;
            currentUser = null;
        }
    }
});

function adminLogin() {
    const username = document.getElementById('adminUsername').value;
    const password = document.getElementById('adminPassword').value;

    fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success && data.user.role === 'admin') {
            currentUser = data.user;
            sessionId = data.sessionId;
            
            localStorage.setItem('adminSessionId', simpleEncrypt(sessionId));
            localStorage.setItem('adminUser', simpleEncrypt(JSON.stringify(currentUser)));
            
            document.getElementById('loginModal').style.display = 'none';
            document.getElementById('adminPanel').style.display = 'block';
            document.getElementById('adminName').textContent = data.user.username;
            
            socket.emit('userOnline', {
                userId: data.user.id,
                username: data.user.username,
                role: data.user.role,
                sessionId: sessionId
            });
            
            loadStats();
            loadPendingBets();
            loadPlayers();
            loadHistory();
            loadTransactions();
            loadBettingStatus();
            loadVideosFromServer();
            loadHouseSession(); // Tải thống kê session nhà cái
            
            setInterval(loadStats, 2000);
            
            // Camera sẽ chỉ bật khi người dùng bấm nút "BẬT CAMERA TRỰC TIẾP"
            setTimeout(() => {
                updateVideoButtonState();
                initializeFreezePercentage();
                initPlaylistMode();
                autoLoadAndPlayFirstVideo();
            }, 500);
        } else {
            document.getElementById('loginError').textContent = 'Sai tên đăng nhập hoặc mật khẩu hoặc không có quyền admin';
        }
    });
}

function copyPlayerLinkQuick() {
    const playerUrl = window.location.origin + '/player';
    
    navigator.clipboard.writeText(playerUrl).then(() => {
        console.log('✅ Đã copy link:', playerUrl);
        hapticFeedback(20);
    }).catch(err => {
        console.error('❌ Lỗi khi copy:', err);
    });
}

function copyPlayerLink() {
    copyPlayerLinkQuick();
}

function togglePlayerLink() {
    copyPlayerLinkQuick();
}

function togglePlayerVideoControl() {
    isPlayerVideoControlLocked = !isPlayerVideoControlLocked;
    
    const btn = document.getElementById('togglePlayerControlBtn');
    if (isPlayerVideoControlLocked) {
        btn.style.background = '#f44336';
        btn.innerHTML = '🔒 KHÓA - Người chơi KHÔNG thể chọn video';
    } else {
        btn.style.background = '#4CAF50';
        btn.innerHTML = '🔓 MỞ - Người chơi CÓ THỂ chọn video';
    }
    
    socket.emit('togglePlayerVideoControl', { isLocked: isPlayerVideoControlLocked });
    console.log(`🔐 ${isPlayerVideoControlLocked ? 'Đã KHÓA' : 'Đã MỞ KHÓA'} chức năng chọn video cho người chơi`);
    hapticFeedback(30);
}

function updateFreezePixel(value) {
    freezePixelPosition = parseInt(value);
    const display = document.getElementById('freezePixelDisplay');
    const slider = document.getElementById('freezePixelSlider');
    
    // Tính phần trăm
    const percentage = (freezePixelPosition / 800) * 100;
    
    if (display) {
        display.textContent = `${freezePixelPosition}px (${percentage.toFixed(0)}%)`;
    }
    
    // Cập nhật gradient của slider
    if (slider) {
        slider.style.background = `linear-gradient(to right, #1976D2 0%, #1976D2 ${percentage}%, rgba(255,255,255,0.3) ${percentage}%, rgba(255,255,255,0.3) 100%)`;
    }
    
    // Lưu vào localStorage
    localStorage.setItem('freezePixelPosition', freezePixelPosition);
    
    // Gửi qua socket đến tất cả clients
    socket.emit('updateFreezePixel', { pixel: freezePixelPosition });
    
    console.log(`📸 Đã cập nhật vị trí đứng hình: ${freezePixelPosition}px (${percentage.toFixed(1)}%)`);
}

function updateFreezePixelTop(value) {
    freezePixelTopPosition = parseInt(value);
    const display = document.getElementById('freezePixelTopDisplay');
    const slider = document.getElementById('freezePixelTopSlider');
    
    // Tính phần trăm
    const percentage = (freezePixelTopPosition / 800) * 100;
    
    if (display) {
        display.textContent = `${freezePixelTopPosition}px (${percentage.toFixed(0)}%)`;
    }
    
    // Cập nhật gradient của slider
    if (slider) {
        slider.style.background = `linear-gradient(to right, #FF9800 0%, #FF9800 ${percentage}%, rgba(255,255,255,0.3) ${percentage}%, rgba(255,255,255,0.3) 100%)`;
    }
    
    // Lưu vào localStorage
    localStorage.setItem('freezePixelTopPosition', freezePixelTopPosition);
    
    // Gửi qua socket đến tất cả clients
    socket.emit('updateFreezePixelTop', { pixel: freezePixelTopPosition });
    
    console.log(`📸 Đã cập nhật vị trí đứng hình VIDEO TRÊN: ${freezePixelTopPosition}px (${percentage.toFixed(1)}%)`);
}

function initializeFreezePercentage() {
    // Load giá trị từ localStorage - Video chính
    const saved = localStorage.getItem('freezePixelPosition');
    if (saved) {
        freezePixelPosition = parseInt(saved);
    }
    
    const slider = document.getElementById('freezePixelSlider');
    const display = document.getElementById('freezePixelDisplay');
    
    if (slider) {
        slider.value = freezePixelPosition;
        const percentage = (freezePixelPosition / 800) * 100;
        slider.style.background = `linear-gradient(to right, #1976D2 0%, #1976D2 ${percentage}%, rgba(255,255,255,0.3) ${percentage}%, rgba(255,255,255,0.3) 100%)`;
    }
    
    if (display) {
        const percentage = (freezePixelPosition / 800) * 100;
        display.textContent = `${freezePixelPosition}px (${percentage.toFixed(0)}%)`;
    }
    
    // Load giá trị từ localStorage - Video trên
    const savedTop = localStorage.getItem('freezePixelTopPosition');
    if (savedTop) {
        freezePixelTopPosition = parseInt(savedTop);
    }
    
    const sliderTop = document.getElementById('freezePixelTopSlider');
    const displayTop = document.getElementById('freezePixelTopDisplay');
    
    if (sliderTop) {
        sliderTop.value = freezePixelTopPosition;
        const percentageTop = (freezePixelTopPosition / 800) * 100;
        sliderTop.style.background = `linear-gradient(to right, #FF9800 0%, #FF9800 ${percentageTop}%, rgba(255,255,255,0.3) ${percentageTop}%, rgba(255,255,255,0.3) 100%)`;
    }
    
    if (displayTop) {
        const percentageTop = (freezePixelTopPosition / 800) * 100;
        displayTop.textContent = `${freezePixelTopPosition}px (${percentageTop.toFixed(0)}%)`;
    }
    
    console.log(`📸 Khởi tạo vị trí đứng hình: Chính=${freezePixelPosition}px, Trên=${freezePixelTopPosition}px`);
}

function zoomIn() {
    if (zoomLevel < 3) {
        zoomLevel += 0.25;
        applyZoom();
    }
}

function zoomOut() {
    if (zoomLevel > 0.5) {
        zoomLevel -= 0.25;
        applyZoom();
    }
}

function applyZoom() {
    const video = document.getElementById('adminCamera');
    const videoEl = document.getElementById('adminVideo');
    const transform = `translate(${translateX}px, ${translateY}px) scale(${zoomLevel})`;
    if (isVideoPlaying && videoEl.style.display !== 'none') {
        videoEl.style.transform = transform;
        videoEl.style.transformOrigin = 'center center';
    } else {
        video.style.transform = transform;
        video.style.transformOrigin = 'center center';
    }
}

function moveUp() {
    translateY -= 20;
    applyZoom();
}

function moveDown() {
    translateY += 20;
    applyZoom();
}

function moveLeft() {
    translateX -= 20;
    applyZoom();
}

function moveRight() {
    translateX += 20;
    applyZoom();
}

function resetPosition() {
    translateX = 0;
    translateY = 0;
    zoomLevel = 1;
    applyZoom();
}

function toggleControls() {
    const controls = document.getElementById('advancedControls');
    if (controls && controls.style.display === 'none') {
        controls.style.display = 'flex';
    } else if (controls) {
        controls.style.display = 'none';
    }
}

function toggleControlPanel() {
    const panel = document.getElementById('controlPanel');
    const gearBtn = document.getElementById('settingsGearBtn');
    
    if (panel.style.bottom === '0px' || panel.style.bottom === '0%') {
        panel.style.bottom = '-60%';
        gearBtn.style.transform = 'rotate(0deg)';
    } else {
        panel.style.bottom = '0px';
        gearBtn.style.transform = 'rotate(180deg)';
    }
}

let videoScrubberUpdateInterval = null;

function seekVideo(value) {
    const videoEl = document.getElementById('adminVideo');
    const scrubber = document.getElementById('adminVideoScrubber');
    
    if (!videoEl || !videoEl.duration) return;
    
    const newTime = (value / 100) * videoEl.duration;
    videoEl.currentTime = newTime;
    
    if (scrubber && scrubber.duration) {
        scrubber.currentTime = newTime;
    }
    
    updateVideoScrubberDisplay();
    
    // 🔄 ĐỒNG BỘ thời gian video cho Player
    syncVideoTimeToPlayers(newTime);
}

function toggleVideoPlayPause() {
    const videoEl = document.getElementById('adminVideo');
    const btn = document.getElementById('videoPlayPauseBtn');
    
    if (!videoEl) return;
    
    if (videoEl.paused) {
        videoEl.play();
        if (btn) btn.textContent = '⏸️ Pause';
    } else {
        videoEl.pause();
        if (btn) btn.textContent = '▶️ Play';
    }
}

function skipVideoBackward() {
    const videoEl = document.getElementById('adminVideo');
    const scrubber = document.getElementById('adminVideoScrubber');
    
    if (!videoEl) return;
    
    videoEl.currentTime = Math.max(0, videoEl.currentTime - 10);
    
    if (scrubber) {
        scrubber.currentTime = videoEl.currentTime;
    }
    
    updateVideoScrubberDisplay();
    
    // 🔄 ĐỒNG BỘ thời gian video cho Player
    syncVideoTimeToPlayers(videoEl.currentTime);
}

function skipVideoForward() {
    const videoEl = document.getElementById('adminVideo');
    const scrubber = document.getElementById('adminVideoScrubber');
    
    if (!videoEl) return;
    
    videoEl.currentTime = Math.min(videoEl.duration, videoEl.currentTime + 10);
    
    if (scrubber) {
        scrubber.currentTime = videoEl.currentTime;
    }
    
    updateVideoScrubberDisplay();
    
    // 🔄 ĐỒNG BỘ thời gian video cho Player
    syncVideoTimeToPlayers(videoEl.currentTime);
}

function updateVideoScrubberDisplay() {
    const videoEl = document.getElementById('adminVideo');
    const seekBar = document.getElementById('videoSeekBar');
    const currentTimeEl = document.getElementById('videoCurrentTime');
    const totalTimeEl = document.getElementById('videoTotalTime');
    
    if (!videoEl || !videoEl.duration) return;
    
    const currentTime = videoEl.currentTime;
    const duration = videoEl.duration;
    
    const percentage = (currentTime / duration) * 100;
    
    if (seekBar) {
        seekBar.value = percentage;
        seekBar.style.background = `linear-gradient(to right, #9C27B0 0%, #9C27B0 ${percentage}%, rgba(255,255,255,0.3) ${percentage}%, rgba(255,255,255,0.3) 100%)`;
    }
    
    if (currentTimeEl) {
        const mins = Math.floor(currentTime / 60);
        const secs = Math.floor(currentTime % 60);
        currentTimeEl.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    
    if (totalTimeEl) {
        const mins = Math.floor(duration / 60);
        const secs = Math.floor(duration % 60);
        totalTimeEl.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
}

function startVideoScrubberUpdate() {
    if (videoScrubberUpdateInterval) {
        clearInterval(videoScrubberUpdateInterval);
    }
    
    videoScrubberUpdateInterval = setInterval(() => {
        updateVideoScrubberDisplay();
    }, 500);
    
    const controlEl = document.getElementById('videoScrubberControl');
    if (controlEl) {
        controlEl.style.display = 'block';
    }
}

function stopVideoScrubberUpdate() {
    if (videoScrubberUpdateInterval) {
        clearInterval(videoScrubberUpdateInterval);
        videoScrubberUpdateInterval = null;
    }
    
    const controlEl = document.getElementById('videoScrubberControl');
    if (controlEl) {
        controlEl.style.display = 'none';
    }
}

async function uploadVideoToServer(event) {
    const files = Array.from(event.target.files);
    if (!files || files.length === 0) return;
    
    const invalidFiles = files.filter(file => !file.type.startsWith('video/'));
    if (invalidFiles.length > 0) {
        alert('❌ Vui lòng chỉ chọn file video!');
        event.target.value = '';
        return;
    }
    
    const oversizedFiles = files.filter(file => file.size > 5 * 1024 * 1024 * 1024);
    if (oversizedFiles.length > 0) {
        alert(`❌ Có ${oversizedFiles.length} video quá lớn! Tối đa 5GB mỗi file`);
        event.target.value = '';
        return;
    }
    
    const formData = new FormData();
    files.forEach(file => {
        formData.append('videos', file);
    });
    
    const totalSize = files.reduce((sum, file) => sum + file.size, 0);
    const totalSizeMB = (totalSize / 1024 / 1024).toFixed(2);
    console.log(`📤 Đang upload ${files.length} video (Tổng: ${totalSizeMB} MB)...`);
    
    const progressContainer = document.createElement('div');
    progressContainer.style.cssText = 'position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(0,0,0,0.95); padding: 30px; border-radius: 15px; z-index: 10000; min-width: 400px; box-shadow: 0 10px 40px rgba(0,0,0,0.5);';
    progressContainer.innerHTML = `
        <div style="color: white; font-size: 18px; font-weight: bold; margin-bottom: 15px; text-align: center;">📤 Đang upload video...</div>
        <div style="color: #4CAF50; font-size: 14px; margin-bottom: 10px; text-align: center;">${files.length} file • ${totalSizeMB} MB</div>
        <div style="background: rgba(255,255,255,0.1); height: 30px; border-radius: 15px; overflow: hidden; margin-bottom: 10px;">
            <div id="uploadProgressBar" style="background: linear-gradient(90deg, #4CAF50, #8BC34A); height: 100%; width: 0%; transition: width 0.3s; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; font-size: 14px;"></div>
        </div>
        <div id="uploadSpeed" style="color: #fff; font-size: 13px; text-align: center;">Tốc độ: -- MB/s</div>
    `;
    document.body.appendChild(progressContainer);
    
    const progressBar = document.getElementById('uploadProgressBar');
    const speedDisplay = document.getElementById('uploadSpeed');
    let startTime = Date.now();
    let lastLoaded = 0;
    let lastTime = startTime;
    
    try {
        if (!sessionId) {
            alert('❌ Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại!');
            if (document.body.contains(progressContainer)) {
                document.body.removeChild(progressContainer);
            }
            event.target.value = '';
            return;
        }
        
        const xhr = new XMLHttpRequest();
        
        xhr.upload.addEventListener('progress', (e) => {
            if (e.lengthComputable) {
                const percent = Math.round((e.loaded / e.total) * 100);
                progressBar.style.width = percent + '%';
                progressBar.textContent = percent + '%';
                
                const currentTime = Date.now();
                const timeDiff = (currentTime - lastTime) / 1000;
                const loadedDiff = e.loaded - lastLoaded;
                
                if (timeDiff > 0.5) {
                    const speedMBps = (loadedDiff / timeDiff / 1024 / 1024).toFixed(2);
                    const remainingBytes = e.total - e.loaded;
                    const remainingSeconds = remainingBytes / (loadedDiff / timeDiff);
                    const remainingMinutes = Math.ceil(remainingSeconds / 60);
                    
                    speedDisplay.textContent = `Tốc độ: ${speedMBps} MB/s ${remainingMinutes > 0 ? `• Còn ~${remainingMinutes} phút` : ''}`;
                    
                    lastLoaded = e.loaded;
                    lastTime = currentTime;
                }
            }
        });
        
        xhr.onload = async function() {
            document.body.removeChild(progressContainer);
            
            if (xhr.status === 200) {
                const data = JSON.parse(xhr.responseText);
                if (data.success) {
                    console.log(`✅ Upload thành công ${data.count} video:`, data.files);
                    const fileList = data.files.map(f => `• ${f.originalName} (${f.sizeMB} MB)`).join('\n');
                    alert(`✅ Upload thành công ${data.count} video!\n\n${fileList}`);
                    
                    await loadVideosFromServer();
                    
                    if (videoFiles.length > 0) {
                        selectVideo(0);
                    }
                } else {
                    alert('❌ Upload thất bại: ' + data.message);
                }
            } else {
                alert('❌ Lỗi upload: ' + xhr.statusText);
            }
        };
        
        xhr.onerror = function() {
            document.body.removeChild(progressContainer);
            console.error('❌ Lỗi upload');
            alert('❌ Lỗi khi upload video. Vui lòng thử lại!');
        };
        
        xhr.open('POST', '/api/upload-video');
        xhr.setRequestHeader('X-Session-ID', sessionId);
        xhr.send(formData);
        
    } catch (error) {
        if (document.body.contains(progressContainer)) {
            document.body.removeChild(progressContainer);
        }
        console.error('❌ Lỗi upload:', error);
        alert('❌ Lỗi khi upload video. Vui lòng thử lại!');
    }
    
    event.target.value = '';
}

function updateVideoLibraryDisplay() {
    const library = document.getElementById('videoLibrary');
    const videoList = document.getElementById('videoList');
    
    if (!library || !videoList) return;
    
    if (videoFiles.length === 0) {
        library.style.display = 'none';
        updateVideoButtonState();
        return;
    }
    
    library.style.display = 'block';
    updateVideoButtonState();
    
    videoList.innerHTML = videoFiles.map((video, index) => {
        const isLocal = video.isLocalVideo === true;
        const isICloud = video.isICloudEvent === true;
        const sizeDisplay = isLocal ? formatFileSize(video.size) : (isICloud ? 'SỰ KIỆN' : (video.size + 'MB'));
        const sourceIcon = isLocal ? '⚡' : (isICloud ? '📋' : '☁️');
        const sourceColor = isLocal ? '#FF6B35' : (isICloud ? '#ffd700' : '#4CAF50');
        
        return `
        <div style="display: flex; align-items: center; gap: 8px; padding: 8px; background: ${index === currentVideoIndex ? 'rgba(76, 175, 80, 0.3)' : 'rgba(255,255,255,0.05)'}; border-radius: 6px; margin-bottom: 5px; border: 2px solid ${index === currentVideoIndex ? '#4CAF50' : 'transparent'};">
            <span style="color: ${index === currentVideoIndex ? '#4CAF50' : '#ffd700'}; font-size: 11px; font-weight: bold; min-width: 25px;">#${index + 1}</span>
            <span style="color: ${sourceColor}; font-size: 12px;" title="${isICloud ? 'Kịch bản sự kiện iCloud' : (isLocal ? 'Video từ máy' : 'Video trên server')}">${sourceIcon}</span>
            <button onclick="selectVideo(${index})" style="flex: 1; background: ${index === currentVideoIndex ? '#4CAF50' : (isICloud ? '#FF9800' : '#2196F3')}; padding: 8px; border: none; border-radius: 5px; color: white; cursor: pointer; font-size: 11px; font-weight: bold; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                ${index === currentVideoIndex ? '▶️ ' : ''}${video.name}
            </button>
            <span style="color: #aaa; font-size: 10px; white-space: nowrap;">${sizeDisplay}</span>
            <button onclick="playSelectedVideo(${index})" style="background: #4CAF50; padding: 6px 10px; border: none; border-radius: 5px; color: white; cursor: pointer; font-size: 11px; font-weight: bold;">▶️</button>
            ${isICloud ? '' : `<button onclick="removeVideo(${index})" style="background: #f44336; padding: 6px 10px; border: none; border-radius: 5px; color: white; cursor: pointer; font-size: 11px; font-weight: bold;">🗑️</button>`}
        </div>
    `}).join('');
    
    // Cập nhật tên video trong phần hiển thị video đang chọn
    const videoSourceDisplay = document.getElementById('videoSourceDisplay');
    const video1NameEl = document.getElementById('video1Name');
    const video2NameEl = document.getElementById('video2Name');
    
    if (videoFiles.length > 0 && videoSourceDisplay) {
        videoSourceDisplay.style.display = 'block';
        
        // C5 → Video 1 (index 0)
        if (video1NameEl && videoFiles[0]) {
            video1NameEl.textContent = videoFiles[0].name;
        }
        
        // C3 → Video 2 (index 1)
        if (video2NameEl && videoFiles[1]) {
            video2NameEl.textContent = videoFiles[1].name;
        } else if (video2NameEl) {
            video2NameEl.textContent = 'Chưa có video thứ 2';
        }
    }
}

function selectVideo(index) {
    if (index < 0 || index >= videoFiles.length) return;
    
    const wasPlaying = isVideoPlaying;
    
    currentVideoIndex = index;
    const selectedVideo = videoFiles[index];
    
    // Hỗ trợ cả video từ server (có url) và video upload local (có blob url)
    if (selectedVideo.isServerVideo && selectedVideo.url) {
        videoFile = { serverUrl: selectedVideo.url, isServerVideo: true };
    } else if (selectedVideo.isLocalVideo && selectedVideo.url) {
        // Video local từ thiết bị - sử dụng blob URL
        videoFile = { localUrl: selectedVideo.url, isLocalVideo: true };
    } else if (selectedVideo.isCloudflareStream && selectedVideo.url) {
        // Cloudflare Stream - chuyển đổi watch URL sang HLS endpoint
        let hlsUrl = selectedVideo.url;
        if (hlsUrl.includes('/watch')) {
            hlsUrl = hlsUrl.replace('/watch', '/manifest/video.m3u8');
        }
        videoFile = { cloudflareUrl: hlsUrl, isCloudflareStream: true };
        console.log(`☁️ Cloudflare HLS URL: ${hlsUrl}`);
    } else if (selectedVideo.isDirectStream && selectedVideo.url) {
        // Phát trực tiếp - Hỗ trợ LVPR, HLS, MP4
        videoFile = { directUrl: selectedVideo.url, isDirectStream: true };
        console.log(`🔴 Direct Stream URL: ${selectedVideo.url}`);
    } else if (selectedVideo.file) {
        videoFile = selectedVideo.file;
    }
    
    currentVideoName = selectedVideo.name;
    console.log('📹 Đã chọn video:', selectedVideo.name);
    
    // Tự động load kịch bản markers cho video này
    if (selectedVideo.isICloudEvent) {
        console.log('📋 Đang nạp kịch bản markers cho sự kiện:', selectedVideo.name);
        // Tìm kịch bản trong timelineSegments (đã được lưu trong db.json)
        authFetch('/api/get-timelines')
            .then(res => res.json())
            .then(data => {
                if (data.success && data.segments) {
                    const segment = data.segments.find(s => s.name === selectedVideo.name);
                    if (segment) {
                        timelineMarkers = segment.markers.map(m => ({
                            ...m,
                            id: m.id || Date.now() + Math.random()
                        }));
                        renderTimelineMarkers();
                        console.log(`✅ Đã nạp ${timelineMarkers.length} markers cho sự kiện ${selectedVideo.name}`);
                        showNotification(`✅ Đã nạp ${timelineMarkers.length} sự kiện cho kịch bản này!`);
                    }
                }
            })
            .catch(err => console.error('❌ Lỗi khi nạp kịch bản markers:', err));
    } else {
        loadTimelineForVideo(currentVideoName);
    }
    
    updateVideoLibraryDisplay();
    updateVideoButtonState();
    
    if (wasPlaying) {
        stopVideo();
        savedVideoTime = 0;
        setTimeout(() => {
            loadVideoPreview();
            startVideoImmediate();
        }, 100);
    } else {
        savedVideoTime = 0;
        loadVideoPreview();
    }
}

function playSelectedVideo(index) {
    selectVideo(index);
    
    if (isVideoPlaying) {
        stopVideo();
        setTimeout(() => {
            startVideoImmediate();
        }, 100);
    } else {
        startVideoImmediate();
    }
}

async function loadVideosFromServer() {
    try {
        const response = await authFetch('/api/videos');
        const data = await response.json();
        
        if (data.success && data.videos) {
            videoFiles = data.videos.map(video => ({
                name: video.filename,
                size: (video.size / 1024 / 1024).toFixed(2),
                url: video.path,
                filename: video.filename,
                isServerVideo: true
            }));
            
            console.log(`✅ Đã load ${videoFiles.length} video từ server`);
            updateVideoLibraryDisplay();
        }
    } catch (error) {
        console.error('❌ Lỗi khi load videos từ server:', error);
    }
}

// ✅ TỰ ĐỘNG LOAD VÀ PHÁT VIDEO ĐẦU TIÊN KHI ADMIN MỞ TRANG
function autoLoadAndPlayFirstVideo() {
    const cloudflareUrl = 'https://customer-9q5zbzt0xtwopuyw.cloudflarestream.com/3489550a72ece97538667124bb2e9fda/watch';
    
    setTimeout(async () => {
        // Kiểm tra xem đã có video Cloudflare này trong danh sách chưa
        let cloudflareIndex = videoFiles.findIndex(v => v.url === cloudflareUrl || v.url === cloudflareUrl.replace('/watch', '/manifest/video.m3u8'));
        
        if (cloudflareIndex === -1) {
            console.log('☁️ Thêm video Cloudflare mặc định vào danh sách');
            const videoEntry = {
                name: `Cloudflare Stream - Hệ thống`,
                url: cloudflareUrl,
                isServerVideo: false,
                isCloudflareStream: true,
                addedAt: Date.now()
            };
            videoFiles.unshift(videoEntry); // Thêm vào đầu danh sách
            cloudflareIndex = 0;
        }

        // TỰ ĐỘNG THÊM 3 SỰ KIỆN ICLOUD VÀO DANH SÁCH VIDEO
        console.log('📋 Đang kiểm tra 3 sự kiện iCloud...');
        try {
            const response = await authFetch('/api/get-timelines');
            const data = await response.json();
            if (data.success && data.segments) {
                const icloudEvents = data.segments.filter(s => s.name.startsWith('Sự_kiện_iCloud_'));
                icloudEvents.forEach(event => {
                    const exists = videoFiles.some(v => v.name === event.name);
                    if (!exists) {
                        videoFiles.push({
                            name: event.name,
                            url: cloudflareUrl,
                            isServerVideo: false,
                            isCloudflareStream: true,
                            addedAt: Date.now(),
                            isICloudEvent: true
                        });
                        console.log(`✅ Đã thêm sự kiện vào danh sách video: ${event.name}`);
                    }
                });
            }
        } catch (e) {
            console.error('❌ Lỗi khi tự động thêm sự kiện vào video list:', e);
        }

        updateVideoLibraryDisplay();
        console.log(`🎬 Tự động load video Cloudflare: ${videoFiles[cloudflareIndex].name}`);
        selectVideo(cloudflareIndex);
        isVideoPlaying = true;
        startVideoImmediate();
        console.log(`✅ Tự động phát video Cloudflare!`);
    }, 1500);
}

function removeVideo(index) {
    if (index < 0 || index >= videoFiles.length) return;
    
    const removed = videoFiles[index];
    
    if (!confirm(`Bạn có chắc muốn xóa video "${removed.name}"?`)) {
        return;
    }
    
    if (removed.isServerVideo && removed.filename) {
        authFetch(`/api/videos/${removed.filename}`, {
            method: 'DELETE'
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                console.log('✅ Đã xóa video trên server:', removed.name);
                removeVideoFromList(index);
            } else {
                alert('❌ Lỗi khi xóa video: ' + (data.message || 'Không xác định'));
            }
        })
        .catch(error => {
            console.error('❌ Lỗi khi xóa video:', error);
            alert('❌ Lỗi kết nối khi xóa video');
        });
    } else {
        if (removed.url) {
            URL.revokeObjectURL(removed.url);
        }
        removeVideoFromList(index);
    }
}

function removeVideoFromList(index) {
    videoFiles.splice(index, 1);
    
    if (currentVideoIndex === index) {
        if (videoFiles.length > 0) {
            currentVideoIndex = Math.min(index, videoFiles.length - 1);
            selectVideo(currentVideoIndex);
        } else {
            currentVideoIndex = -1;
            videoFile = null;
            updateVideoButtonState();
        }
    } else if (currentVideoIndex > index) {
        currentVideoIndex--;
    }
    
    console.log('🗑️ Đã xóa video khỏi danh sách');
    updateVideoLibraryDisplay();
}

function updateVideoButtonState() {
    const videoBtn = document.getElementById('startVideoBtn');
    if (!videoBtn) return;
    
    if (!videoFile) {
        videoBtn.style.opacity = '0.5';
        videoBtn.style.pointerEvents = 'none';
        videoBtn.title = 'Vui lòng chọn video từ thư viện trước';
    } else {
        videoBtn.style.opacity = '1';
        videoBtn.style.pointerEvents = 'auto';
        videoBtn.title = '';
    }
}


function loadVideoPreview() {
    if (!videoFile) {
        console.log('❌ Không có video nào được chọn!');
        return;
    }
    
    const container = document.getElementById('previewVideoContainer');
    const scrubber = document.getElementById('adminVideoScrubber');
    
    if (!container || !scrubber) return;
    
    const url = (currentVideoIndex >= 0 && videoFiles[currentVideoIndex]) 
        ? videoFiles[currentVideoIndex].url 
        : URL.createObjectURL(videoFile);
    
    scrubber.src = url;
    scrubber.currentTime = 0;
    scrubber.muted = true;
    scrubber.controls = false;
    scrubber.preload = 'auto';
    
    let metadataLoaded = false;
    
    scrubber.onloadedmetadata = () => {
        metadataLoaded = true;
        const duration = Math.floor(scrubber.duration);
        const minutes = Math.floor(duration / 60);
        const seconds = duration % 60;
        console.log(`📹 Video đã tải: ${minutes}:${seconds.toString().padStart(2, '0')}`);
        
        const durationEl = document.getElementById('previewVideoDuration');
        if (durationEl) {
            durationEl.textContent = `📹 Thời lượng: ${minutes}:${seconds.toString().padStart(2, '0')} phút`;
        }
        
        scrubber.play().catch(err => console.log('Cannot play preview:', err));
        
        startPreviewTimeUpdate();
        
        console.log(`✅ Video đã tải xong! Thời lượng: ${minutes}:${seconds.toString().padStart(2, '0')} - Video xem trước đang phát`);
        
        // Tự động phát video chính ngay sau khi preview load xong
        setTimeout(() => {
            if (!isVideoPlaying) {
                startVideoImmediate();
            }
        }, 500);
    };
    
    scrubber.onerror = (e) => {
        console.error('❌ Lỗi khi tải video! Có thể video bị lỗi hoặc định dạng không hỗ trợ.');
    };
    
    setTimeout(() => {
        if (!metadataLoaded) {
            console.log('⏳ Video đang tải chậm... Video lớn có thể mất vài giây để load.');
        }
    }, 5000);
    
    container.style.display = 'block';
    
    console.log('🔍 Video preview loaded');
}

function toggleVideo() {
    if (isVideoPlaying) {
        stopVideo();
    } else {
        if (!videoFile) {
            console.log('❌ Vui lòng tải video từ thư viện trước!');
            return;
        }
        startVideoImmediate();
    }
}

function startVideoImmediate() {
    if (!videoFile) {
        console.log('Vui lòng chọn video trước!');
        return;
    }
    
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
        
        if (cameraInterval) {
            clearInterval(cameraInterval);
            cameraInterval = null;
        }
        
        if (videoCheckInterval) {
            clearInterval(videoCheckInterval);
            videoCheckInterval = null;
        }
        
        const camBtn = document.getElementById('startCameraBtn');
        if (camBtn) {
            camBtn.textContent = '🎥 BẬT CAMERA TRỰC TIẾP';
            camBtn.style.background = '#2196F3';
        }
    }
    
    const videoEl = document.getElementById('adminVideo');
    const videoPreview = document.getElementById('adminVideoPreview');
    const cameraEl = document.getElementById('adminCamera');
    const videoBtn = document.getElementById('startVideoBtn');
    const cameraSection = document.querySelector('.camera-section');
    
    cameraEl.srcObject = null;
    
    // Xác định URL dùng
    let url;
    let isHLS = false;
    let isDirectStream = false;
    let isLVPR = false;
    if (currentVideoIndex >= 0 && videoFiles[currentVideoIndex]) {
        const selectedVideo = videoFiles[currentVideoIndex];
        if (selectedVideo.isCloudflareStream) {
            // Cloudflare Stream - sử dụng HLS endpoint
            url = selectedVideo.url.includes('/watch') 
                ? selectedVideo.url.replace('/watch', '/manifest/video.m3u8')
                : selectedVideo.url;
            isHLS = true;
            console.log(`☁️ Dùng HLS URL Cloudflare: ${url}`);
        } else if (selectedVideo.isDirectStream) {
            // Direct Stream - phát trực tiếp
            url = selectedVideo.url;
            isDirectStream = true;
            // Kiểm tra xem có phải LVPR không
            if (selectedVideo.url.includes('lvpr.tv') || selectedVideo.url.includes('lvpr')) {
                isLVPR = true;
                console.log(`🎬 LVPR Stream detected - sẽ dùng proxy backend`);
            } else {
                console.log(`🔴 Direct Stream URL: ${url}`);
            }
        } else {
            url = selectedVideo.url;
        }
    } else {
        url = URL.createObjectURL(videoFile);
    }
    
    // Nếu là LVPR, dùng proxy backend
    if (isLVPR) {
        console.log(`🎬 LVPR Stream detected - sẽ dùng proxy backend`);
        // Proxy qua server: /api/stream-video?url=...
        url = `/api/stream-video?url=${encodeURIComponent(url)}`;
        isDirectStream = false; // Không dùng HLS.js cho LVPR proxy
        console.log(`🔴 Proxy URL: ${url}`);
    }
    
    videoEl.preload = 'auto';
    videoEl.crossOrigin = 'anonymous';
    videoEl.muted = false;
    videoEl.loop = true;
    videoEl.style.display = 'block';
    videoEl.style.backgroundColor = '#000';
    cameraEl.style.display = 'none';
    
    // Sử dụng HLS.js nếu là HLS stream KHÔNG phải LVPR proxy
    if (isHLS && !isLVPR && typeof Hls !== 'undefined' && Hls.isSupported()) {
        console.log('🎬 Sử dụng HLS.js cho streaming');
        if (window.hlsInstance) {
            window.hlsInstance.destroy();
        }
        const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: true,
            crossOrigin: 'anonymous'
        });
        window.hlsInstance = hls;
        hls.loadSource(url);
        hls.attachMedia(videoEl);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
            console.log('✅ HLS Manifest loaded, starting playback...');
            videoEl.play().catch(e => console.log('HLS play error:', e));
        });
        hls.on(Hls.Events.ERROR, (event, data) => {
            console.error('❌ HLS Error:', data);
            if (data.fatal) {
                console.log('🔄 HLS fatal error, trying direct playback fallback...');
                hls.destroy();
                window.hlsInstance = null;
                videoEl.src = url;
                videoEl.play().catch(e => console.log('Fallback play error:', e));
            }
        });
    } else {
        console.log('📹 Setting video source directly:', url);
        videoEl.src = url;
    }
    
    // Error handler cho video element
    videoEl.onerror = (e) => {
        console.error('❌ Video element error:', e);
        const cameraSection = document.querySelector('.camera-section');
        if (cameraSection) {
            // Hiển thị thông báo lỗi trên video
            const errorDiv = document.createElement('div');
            errorDiv.id = 'videoErrorMessage';
            errorDiv.style.cssText = `
                position: absolute;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                background: rgba(0,0,0,0.9);
                color: #ff6b6b;
                padding: 30px;
                border-radius: 15px;
                text-align: center;
                font-size: 16px;
                z-index: 100;
                max-width: 80%;
            `;
            errorDiv.innerHTML = `
                ❌ <strong>Không thể phát video</strong><br>
                URL có thể không hợp lệ hoặc không hỗ trợ.<br>
                <small style="color: #999; margin-top: 10px; display: block;">Kiểm tra console để biết chi tiết</small>
            `;
            const existing = document.getElementById('videoErrorMessage');
            if (existing) existing.remove();
            cameraSection.appendChild(errorDiv);
        }
    };
    
    videoPreview.preload = 'auto';
    videoPreview.crossOrigin = 'anonymous';
    videoPreview.src = url;
    videoPreview.muted = true;
    videoPreview.loop = true;
    videoPreview.style.display = 'none';
    
    // Xóa event listener cũ (nếu có) để tránh duplicate
    videoEl.onended = null;
    videoPreview.onended = null;
    
    // Thêm event listener để đảm bảo video luôn loop hoặc chuyển video tiếp theo (playlist mode)
    videoEl.addEventListener('ended', function() {
        console.log('🔄 Video ended - Checking playlist mode...');
        
        // Reset danh sách sự kiện đã trigger để timeline hoạt động lại từ đầu
        triggeredMarkers.clear();
        console.log('✅ Đã reset triggeredMarkers - Timeline events sẵn sàng trigger lại');
        
        if (isPlaylistMode && videoFiles.length > 1) {
            // Chế độ playlist: chuyển sang video tiếp theo
            console.log('🎵 Playlist mode: Chuyển sang video tiếp theo');
            playNextVideo();
        } else {
            // Chế độ loop: phát lại video hiện tại
            this.currentTime = 0;
            this.play().catch(e => console.log('Auto replay error:', e));
        }
        
        // Cập nhật timeline progress về đầu
        updateTimelineProgress();
    });
    
    videoPreview.addEventListener('ended', function() {
        this.currentTime = 0;
        this.play().catch(e => console.log('Preview auto replay error:', e));
    });
    
    console.log('🎬 Starting video immediately with LOOP enabled...');
    
    // Thêm error handling cho Cloudflare Stream
    videoEl.onerror = (e) => {
        console.error('❌ Lỗi phát video:', e);
        if (videoFiles[currentVideoIndex]?.isCloudflareStream) {
            console.log('❌ Cloudflare Stream không thể phát - kiểm tra URL hoặc CORS');
        }
    };
    
    videoEl.onloadedmetadata = () => {
        if (savedVideoTime > 0) {
            videoEl.currentTime = savedVideoTime;
            videoPreview.currentTime = savedVideoTime;
            console.log(`⏩ Tiếp tục từ: ${Math.floor(savedVideoTime)}s`);
        }
        
        applyZoom();
    };
    
    videoEl.play().then(() => {
        videoPreview.play().catch(e => console.log('Preview play error:', e));
        
        isVideoPlaying = true;
        isPreviewMode = false;
        if (videoBtn) {
            videoBtn.textContent = '⏸️ DỪNG VIDEO TIMELINE';
            videoBtn.style.background = '#f44336';
        }
        
        const togglePreviewBtn = document.getElementById('togglePreviewBtn');
        if (togglePreviewBtn) {
            togglePreviewBtn.style.display = 'block';
        }
        
        console.log('✅ Video playing, starting streaming...');
        
        // Gửi URL video đến Players cho các loại video có thể phát âm thanh
        const selectedVideo = videoFiles[currentVideoIndex];
        if (selectedVideo && selectedVideo.url) {
            let videoUrl = selectedVideo.url;
            let videoType = 'unknown';
            
            // Xác định loại video và xử lý URL nếu cần
            if (selectedVideo.isServerVideo) {
                videoType = 'server';
                socket.emit('videoStarted', { 
                    videoUrl: videoUrl,
                    currentTime: videoEl.currentTime 
                });
                console.log('🔊 Server video: Đã gửi videoUrl để Player phát âm thanh:', videoUrl);
            } else if (selectedVideo.isDirectStream) {
                videoType = 'directStream';
                socket.emit('videoStarted', { 
                    videoUrl: videoUrl,
                    currentTime: videoEl.currentTime,
                    isDirectStream: true
                });
                console.log('🔴 Direct Stream (LVPR): Đã gửi URL để Player phát:', videoUrl);
            } else if (selectedVideo.isCloudflareStream) {
                videoType = 'cloudflareStream';
                const hlsUrl = videoUrl.includes('/watch') 
                    ? videoUrl.replace('/watch', '/manifest/video.m3u8')
                    : videoUrl;
                socket.emit('videoStarted', { 
                    videoUrl: hlsUrl,
                    currentTime: videoEl.currentTime,
                    isCloudflareStream: true
                });
                console.log('☁️ Cloudflare Stream: Đã gửi HLS URL để Player phát:', hlsUrl);
            } else if (selectedVideo.isLocalVideo) {
                console.log('⚠️ Video từ máy (local) - Player sẽ KHÔNG có âm thanh (chỉ có hình ảnh)');
                console.log('💡 Upload video lên server hoặc dùng LVPR/Direct Stream để có âm thanh trên Player!');
            }
        }
        
        streamVideoFrames();
        startLiveVideoTimeUpdate();
        startVideoScrubberUpdate();
        
        applyZoom();
        
        // Khởi động timeline tracking
        triggeredMarkers.clear();
        startTimelineUpdate();
        console.log('⏱️ Timeline tracking đã khởi động');
        
        if ('wakeLock' in navigator) {
            navigator.wakeLock.request('screen').then(lock => {
                wakeLock = lock;
                console.log('Wake Lock activated');
            }).catch(err => console.log('Wake Lock error:', err));
        }
        
        showVideoControls();
        
        setTimeout(() => {
            togglePreviewVideo();
            console.log('🔍 Tự động mở video xem trước');
        }, 500);
        
        console.log('🎬 Video started successfully (immediate mode)');
    }).catch(err => {
        console.log('❌ Lỗi khi phát video:', err);
    });
}

function startVideo() {
    if (!videoFile) {
        console.log('Vui lòng chọn video trước!');
        return;
    }
    
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
        
        if (cameraInterval) {
            clearInterval(cameraInterval);
            cameraInterval = null;
        }
        
        if (videoCheckInterval) {
            clearInterval(videoCheckInterval);
            videoCheckInterval = null;
        }
        
        const camBtn = document.getElementById('startCameraBtn');
        if (camBtn) {
            camBtn.textContent = '🎥 BẬT CAMERA TRỰC TIẾP';
            camBtn.style.background = '#2196F3';
        }
    }
    
    const videoEl = document.getElementById('adminVideo');
    const videoPreview = document.getElementById('adminVideoPreview');
    const cameraEl = document.getElementById('adminCamera');
    const videoBtn = document.getElementById('startVideoBtn');
    
    cameraEl.srcObject = null;
    
    const url = (currentVideoIndex >= 0 && videoFiles[currentVideoIndex]) 
        ? videoFiles[currentVideoIndex].url 
        : URL.createObjectURL(videoFile);
    
    videoEl.src = url;
    videoEl.muted = false;
    videoEl.loop = true; // Đảm bảo video loop liên tục
    videoEl.style.display = 'block';
    cameraEl.style.display = 'none';
    
    videoPreview.src = url;
    videoPreview.muted = true;
    videoPreview.loop = true; // Preview cũng loop
    videoPreview.style.display = 'none';
    
    // Xóa event listener cũ (nếu có)
    videoEl.onended = null;
    videoPreview.onended = null;
    
    // Thêm event listener để đảm bảo video luôn loop hoặc chuyển video tiếp theo (playlist mode)
    videoEl.addEventListener('ended', function() {
        console.log('🔄 Video ended - Checking playlist mode...');
        
        // Reset danh sách sự kiện đã trigger để timeline hoạt động lại từ đầu
        triggeredMarkers.clear();
        console.log('✅ Đã reset triggeredMarkers - Timeline events sẵn sàng trigger lại');
        
        if (isPlaylistMode && videoFiles.length > 1) {
            // Chế độ playlist: chuyển sang video tiếp theo
            console.log('🎵 Playlist mode: Chuyển sang video tiếp theo');
            playNextVideo();
        } else {
            // Chế độ loop: phát lại video hiện tại
            this.currentTime = 0;
            this.play().catch(e => console.log('Auto replay error:', e));
        }
        
        // Cập nhật timeline progress về đầu
        updateTimelineProgress();
    });
    
    videoPreview.addEventListener('ended', function() {
        this.currentTime = 0;
        this.play().catch(e => console.log('Preview auto replay error:', e));
    });
    
    videoEl.onloadedmetadata = async () => {
        try {
            applyZoom();
            
            await videoEl.play();
            await videoPreview.play();
            
            isVideoPlaying = true;
            isPreviewMode = false;
            videoBtn.textContent = '⏹️ DỪNG VIDEO';
            videoBtn.style.background = '#f44336';
            
            const togglePreviewBtn = document.getElementById('togglePreviewBtn');
            if (togglePreviewBtn) {
                togglePreviewBtn.style.display = 'block';
            }
            
            // Chỉ gửi URL video nếu là video từ server (không phải blob URL)
            const selectedVideo = videoFiles[currentVideoIndex];
            if (selectedVideo && selectedVideo.isServerVideo && selectedVideo.url) {
                socket.emit('videoStarted', { 
                    videoUrl: selectedVideo.url,
                    currentTime: videoEl.currentTime 
                });
                console.log('🔊 Đã gửi videoUrl để Player phát âm thanh:', selectedVideo.url);
            } else {
                console.log('⚠️ Video upload local - Player sẽ KHÔNG có âm thanh (chỉ có hình ảnh)');
                console.log('💡 Upload video lên server để có âm thanh trên Player!');
            }
            
            streamVideoFrames();
            startLiveVideoTimeUpdate();
            
            applyZoom();
            
            if ('wakeLock' in navigator) {
                try {
                    wakeLock = await navigator.wakeLock.request('screen');
                    console.log('Wake Lock activated for video');
                } catch (err) {
                    console.log('Wake Lock error:', err);
                }
            }
            
            showVideoControls();
            
            setTimeout(() => {
                togglePreviewVideo();
                console.log('🔍 Tự động mở video xem trước');
            }, 500);
            
            console.log('🎬 Video started (dual video mode)');
        } catch (err) {
            console.log('Error playing video:', err);
        }
    };
}

function stopVideo() {
    const videoEl = document.getElementById('adminVideo');
    const videoPreview = document.getElementById('adminVideoPreview');
    const cameraEl = document.getElementById('adminCamera');
    const videoBtn = document.getElementById('startVideoBtn');
    
    if (videoInterval) {
        clearInterval(videoInterval);
        videoInterval = null;
    }
    
    stopLiveVideoTimeUpdate();
    stopVideoScrubberUpdate();
    
    savedVideoTime = videoEl.currentTime || 0;
    
    videoEl.pause();
    videoEl.src = '';
    videoEl.load();
    videoEl.style.display = 'none';
    
    videoPreview.pause();
    videoPreview.src = '';
    videoPreview.load();
    
    cameraEl.style.display = 'block';
    
    isVideoPlaying = false;
    isPreviewMode = false;
    
    // Thông báo Player dừng audio
    socket.emit('videoStopped');
    console.log('🔇 Đã gửi signal dừng video audio');
    
    if (videoBtn) {
        videoBtn.textContent = '▶️ PHÁT VIDEO TIMELINE';
        videoBtn.style.background = '#9C27B0';
    }
    
    updateVideoButtonState();
    
    const togglePreviewBtn = document.getElementById('togglePreviewBtn');
    if (togglePreviewBtn) {
        togglePreviewBtn.style.display = 'none';
    }
    
    hideVideoControls();
    
    socket.emit('stopCamera');
}

let frozenFrameData = null;
let isFreezeActive = false;
let freezeTimeout = null;
let originalVideoTime = 0;
let freezeStartTime = 0;

function startVideoFreeze() {
    isFreezeActive = true;
    frozenFrameData = null;
    
    if (freezeTimeout) {
        clearTimeout(freezeTimeout);
    }
    
    const videoEl = document.getElementById('adminVideo');
    if (videoEl && videoEl.duration) {
        originalVideoTime = videoEl.currentTime;
        freezeStartTime = Date.now();
        const seekBackTime = Math.max(0, originalVideoTime - 0.5);
        
        videoEl.currentTime = seekBackTime;
        console.log(`🎬 Bắt đầu freeze - Tua lùi 0.5 giây (${originalVideoTime.toFixed(1)}s → ${seekBackTime.toFixed(1)}s) để có frame sạch`);
        console.log(`💾 Lưu vị trí gốc: ${originalVideoTime.toFixed(2)}s`);
    } else {
        console.log('🎬 Bắt đầu freeze - chờ admin mở nắp');
    }
    
    freezeTimeout = setTimeout(() => {
        stopVideoFreeze();
        console.log('⏰ Đã freeze 6 giây - Video tự động chạy lại bình thường');
    }, 6000);
}

function stopVideoFreeze() {
    if (freezeTimeout) {
        clearTimeout(freezeTimeout);
        freezeTimeout = null;
    }
    
    if (isFreezeActive) {
        isFreezeActive = false;
        frozenFrameData = null;
        
        const videoEl = document.getElementById('adminVideo');
        if (videoEl && originalVideoTime > 0) {
            const newTime = originalVideoTime + 6.5;
            videoEl.currentTime = Math.min(newTime, videoEl.duration);
            console.log(`✅ Kết thúc freeze - Tua tới vị trí: ${originalVideoTime.toFixed(2)}s + 6.5s = ${newTime.toFixed(2)}s`);
        } else if (videoEl) {
            console.log(`✅ Kết thúc freeze - Video tiếp tục chạy từ vị trí ${videoEl.currentTime.toFixed(2)}s`);
        } else {
            console.log('✅ Kết thúc freeze - Video chạy lại bình thường');
        }
        
        originalVideoTime = 0;
        freezeStartTime = 0;
    }
}

function streamVideoFrames() {
    const videoEl = document.getElementById('adminVideo');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    
    if (videoInterval) {
        clearInterval(videoInterval);
    }
    
    videoInterval = setInterval(() => {
        if (videoEl && videoEl.videoWidth > 0 && videoEl.readyState === videoEl.HAVE_ENOUGH_DATA && !videoEl.paused) {
            const maxWidth = 480;
            const maxHeight = 360;
            let targetWidth = videoEl.videoWidth;
            let targetHeight = videoEl.videoHeight;
            
            if (targetWidth > maxWidth || targetHeight > maxHeight) {
                const aspectRatio = targetWidth / targetHeight;
                if (targetWidth > maxWidth) {
                    targetWidth = maxWidth;
                    targetHeight = Math.round(maxWidth / aspectRatio);
                }
                if (targetHeight > maxHeight) {
                    targetHeight = maxHeight;
                    targetWidth = Math.round(maxHeight * aspectRatio);
                }
            }
            
            canvas.width = targetWidth;
            canvas.height = targetHeight;
            
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'low';
            
            if (isFreezeActive) {
                if (!frozenFrameData) {
                    ctx.drawImage(videoEl, 0, 0, videoEl.videoWidth, videoEl.videoHeight, 0, 0, canvas.width, canvas.height);
                    frozenFrameData = canvas.toDataURL('image/jpeg', 0.4);
                    console.log(`📸 Chụp frame để freeze tại ${videoEl.currentTime.toFixed(2)}s`);
                }
                socket.emit('startCamera', { frame: frozenFrameData, isVideoFile: true });
            } else {
                ctx.drawImage(videoEl, 0, 0, videoEl.videoWidth, videoEl.videoHeight, 0, 0, canvas.width, canvas.height);
                const frame = canvas.toDataURL('image/jpeg', 0.4);
                socket.emit('startCamera', { frame, isVideoFile: true });
            }
        } else if (videoEl && videoEl.paused && isVideoPlaying && !isManuallyPaused) {
            videoEl.play().catch(err => console.log('Cannot resume video:', err));
        }
    }, 50);
}

let cameraInterval = null;
let videoCheckInterval = null;

function toggleCamera() {
    if (cameraStream) {
        stopCamera();
    } else {
        startCamera();
    }
}

async function startCamera() {
    if (cameraStream) {
        stopCamera();
        return;
    }
    
    if (isVideoPlaying) {
        stopVideo();
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    try {
        cameraStream = await navigator.mediaDevices.getUserMedia({ 
            video: { facingMode: 'environment' },
            audio: false
        });
        
        const video = document.getElementById('adminCamera');
        const videoEl = document.getElementById('adminVideo');
        video.srcObject = cameraStream;
        video.style.display = 'block';
        videoEl.style.display = 'none';
        
        video.onloadedmetadata = async () => {
            await video.play();
            
            if ('wakeLock' in navigator) {
                try {
                    wakeLock = await navigator.wakeLock.request('screen');
                    console.log('Wake Lock activated for camera');
                } catch (err) {
                    console.log('Wake Lock error:', err);
                }
            }
        };
        
        const cameraBtn = document.getElementById('startCameraBtn');
        if (cameraBtn) {
            cameraBtn.textContent = '⏹️ TẮT CAMERA TRỰC TIẾP';
            cameraBtn.style.background = '#f44336';
        }
        
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        if (cameraInterval) {
            clearInterval(cameraInterval);
            cameraInterval = null;
        }
        
        cameraInterval = setInterval(() => {
            if (!cameraStream) return;
            
            if (video.videoWidth > 0 && video.readyState === video.HAVE_ENOUGH_DATA) {
                const maxWidth = 480;
                const maxHeight = 360;
                let targetWidth = video.videoWidth;
                let targetHeight = video.videoHeight;
                
                if (targetWidth > maxWidth || targetHeight > maxHeight) {
                    const aspectRatio = targetWidth / targetHeight;
                    if (targetWidth > maxWidth) {
                        targetWidth = maxWidth;
                        targetHeight = Math.round(maxWidth / aspectRatio);
                    }
                    if (targetHeight > maxHeight) {
                        targetHeight = maxHeight;
                        targetWidth = Math.round(maxHeight * aspectRatio);
                    }
                }
                
                canvas.width = targetWidth;
                canvas.height = targetHeight;
                
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(video, 0, 0, video.videoWidth, video.videoHeight, 0, 0, canvas.width, canvas.height);
                const frame = canvas.toDataURL('image/jpeg', 0.35);
                socket.emit('startCamera', { frame, isVideoFile: false });
            }
        }, 50);
        
        if (videoCheckInterval) {
            clearInterval(videoCheckInterval);
        }
        
        videoCheckInterval = setInterval(() => {
            if (video.paused && !isManuallyPaused) {
                console.log('Video paused, resuming...');
                video.play().catch(err => console.log('Cannot play:', err));
            }
        }, 100);
        
        cameraStream.getTracks().forEach(track => {
            track.onended = () => {
                console.log('Camera stopped, restarting...');
                cameraStream = null;
                setTimeout(startCamera, 1000);
            };
        });
        
    } catch (err) {
        console.log('Không thể truy cập camera: ' + err.message);
    }
}

function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }
    
    if (cameraInterval) {
        clearInterval(cameraInterval);
        cameraInterval = null;
    }
    
    if (videoCheckInterval) {
        clearInterval(videoCheckInterval);
        videoCheckInterval = null;
    }
    
    const video = document.getElementById('adminCamera');
    if (video) {
        video.srcObject = null;
    }
    
    const cameraBtn = document.getElementById('startCameraBtn');
    if (cameraBtn) {
        cameraBtn.textContent = '🎥 BẬT CAMERA TRỰC TIẾP';
        cameraBtn.style.background = '#2196F3';
    }
    const micBtn = document.getElementById('micBtn');
    if (micBtn) {
        micBtn.style.display = 'none';
    }
    
    console.log('📤 Admin sending stopCamera event to server');
    socket.emit('stopCamera');
    console.log('✅ stopCamera event sent');
}

function authFetch(url, options = {}) {
    const headers = options.headers || {};
    headers['x-session-id'] = sessionId;
    return fetch(url, { ...options, headers });
}

function showTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
    
    event.target.classList.add('active');
    document.getElementById(tabName + 'Tab').classList.add('active');
    
    if (tabName === 'bets') {
        loadPendingBets();
    } else if (tabName === 'players') {
        loadPlayers();
    } else if (tabName === 'history') {
        loadHistory();
    } else if (tabName === 'transactions') {
        loadTransactions();
        loadPlayersToDropdowns();
    }
}

function loadPendingBets() {
    authFetch('/api/bets')
        .then(res => res.json())
        .then(data => {
            const approved = data.bets.filter(b => b.status === 'approved' && !b.result);
            displayBets(approved, 'approvedBets');
        });
}

function displayBets(bets, containerId) {
    const container = document.getElementById(containerId);
    container.innerHTML = '';
    
    if (bets.length === 0) {
        container.innerHTML = '<p style="color: #888;">Chưa có cược nào</p>';
        return;
    }
    
    bets.forEach(bet => {
        const div = document.createElement('div');
        div.className = 'bet-item';
        div.innerHTML = `
            <div class="bet-info">
                <div><strong>${bet.userId}</strong> đặt <strong>${bet.amount.toLocaleString()}</strong> VNĐ vào <strong>${bet.type}</strong></div>
                <div style="color: #888; font-size: 12px;">${new Date(bet.timestamp).toLocaleString()}</div>
            </div>
        `;
        container.appendChild(div);
    });
}

let selectedResultNumber = null;
let selectedDice1 = null;
let selectedDice2 = null;
let selectedDice3 = null;

function selectDiceRow1(value) {
    hapticFeedback(15);
    selectedDice1 = value;
    
    const row = document.getElementById('diceRow1');
    row.querySelectorAll('.dice-icon-btn').forEach(dice => {
        dice.classList.remove('selected');
    });
    event.target.closest('.dice-icon-btn').classList.add('selected');
    
    timelineDiceSelection.dice1 = value;
    syncTimelineDiceRow(1, value);
    
    calculateDiceTotal();
}

function selectDiceRow2(value) {
    hapticFeedback(15);
    selectedDice2 = value;
    
    const row = document.getElementById('diceRow2');
    row.querySelectorAll('.dice-icon-btn').forEach(dice => {
        dice.classList.remove('selected');
    });
    event.target.closest('.dice-icon-btn').classList.add('selected');
    
    timelineDiceSelection.dice2 = value;
    syncTimelineDiceRow(2, value);
    
    calculateDiceTotal();
}

function selectDiceRow3(value) {
    hapticFeedback(15);
    selectedDice3 = value;
    
    const row = document.getElementById('diceRow3');
    row.querySelectorAll('.dice-icon-btn').forEach(dice => {
        dice.classList.remove('selected');
    });
    event.target.closest('.dice-icon-btn').classList.add('selected');
    
    timelineDiceSelection.dice3 = value;
    syncTimelineDiceRow(3, value);
    
    calculateDiceTotal();
}

function emitDiceSelection() {
    if (selectedDice1 !== null || selectedDice2 !== null || selectedDice3 !== null) {
        socket.emit('adminDiceSelected', {
            dice1: selectedDice1,
            dice2: selectedDice2,
            dice3: selectedDice3
        });
    }
}

function updateAdminDiceDisplay(dice1, dice2, dice3) {
    // Cập nhật UI hiển thị dice đã chọn trên các hàng dice trong admin
    
    // Update row 1
    const row1 = document.getElementById('diceRow1');
    if (row1) {
        row1.querySelectorAll('.dice-icon-btn').forEach(dice => {
            dice.classList.remove('selected');
        });
        const dice1Btn = row1.querySelector(`.dice-${dice1}`);
        if (dice1Btn) {
            dice1Btn.classList.add('selected');
        }
    }
    
    // Update row 2
    const row2 = document.getElementById('diceRow2');
    if (row2) {
        row2.querySelectorAll('.dice-icon-btn').forEach(dice => {
            dice.classList.remove('selected');
        });
        const dice2Btn = row2.querySelector(`.dice-${dice2}`);
        if (dice2Btn) {
            dice2Btn.classList.add('selected');
        }
    }
    
    // Update row 3
    const row3 = document.getElementById('diceRow3');
    if (row3) {
        row3.querySelectorAll('.dice-icon-btn').forEach(dice => {
            dice.classList.remove('selected');
        });
        const dice3Btn = row3.querySelector(`.dice-${dice3}`);
        if (dice3Btn) {
            dice3Btn.classList.add('selected');
        }
    }
    
    console.log(`🎲 Đã cập nhật UI admin dice: ${dice1}-${dice2}-${dice3}`);
}

function updateAutoModeDiceDisplay(dice1, dice2, dice3) {
    // Cập nhật hiển thị xúc xắc trong AUTO MODE
    
    // Reset tất cả dice buttons
    for (let row = 1; row <= 3; row++) {
        for (let num = 1; num <= 6; num++) {
            const btn = document.getElementById(`autoDice${row}_${num}`);
            if (btn) {
                btn.classList.remove('active');
            }
        }
    }
    
    // Highlight các dice đã chọn
    const dice1Btn = document.getElementById(`autoDice1_${dice1}`);
    const dice2Btn = document.getElementById(`autoDice2_${dice2}`);
    const dice3Btn = document.getElementById(`autoDice3_${dice3}`);
    
    if (dice1Btn) dice1Btn.classList.add('active');
    if (dice2Btn) dice2Btn.classList.add('active');
    if (dice3Btn) dice3Btn.classList.add('active');
    
    // Tính toán kết quả
    const total = dice1 + dice2 + dice3;
    const taixiu = total >= 11 ? 'TÀI' : 'XỈU';
    const chanle = total % 2 === 0 ? 'CHẴN' : 'LẺ';
    
    // Cập nhật bảng hiển thị
    const totalDisplay = document.getElementById('autoModeDiceTotal');
    const taixiuDisplay = document.getElementById('autoModeDiceTaiXiu');
    const chanleDisplay = document.getElementById('autoModeDiceChanLe');
    
    if (totalDisplay) {
        totalDisplay.textContent = total;
        totalDisplay.style.color = '#FFD700';
    }
    
    if (taixiuDisplay) {
        taixiuDisplay.textContent = taixiu;
        taixiuDisplay.style.color = taixiu === 'TÀI' ? '#FF6B6B' : '#4ECDC4';
    }
    
    if (chanleDisplay) {
        chanleDisplay.textContent = chanle;
        chanleDisplay.style.color = chanle === 'CHẴN' ? '#4CAF50' : '#FF9800';
    }
    
    console.log(`🎲 Đã cập nhật AUTO MODE dice: ${dice1}-${dice2}-${dice3} = ${total} (${taixiu}, ${chanle})`);
}

function clearAutoModeDiceDisplay() {
    // Reset tất cả dice buttons
    for (let row = 1; row <= 3; row++) {
        for (let num = 1; num <= 6; num++) {
            const btn = document.getElementById(`autoDice${row}_${num}`);
            if (btn) {
                btn.classList.remove('active');
            }
        }
    }
    
    // Reset bảng hiển thị
    const totalDisplay = document.getElementById('autoModeDiceTotal');
    const taixiuDisplay = document.getElementById('autoModeDiceTaiXiu');
    const chanleDisplay = document.getElementById('autoModeDiceChanLe');
    
    if (totalDisplay) totalDisplay.textContent = '-';
    if (taixiuDisplay) taixiuDisplay.textContent = '-';
    if (chanleDisplay) chanleDisplay.textContent = '-';
}

function calculateDiceTotal() {
    const resultDisplay = document.getElementById('diceResultDisplay');
    const resultText = document.getElementById('diceResultText');
    
    for (let num = 3; num <= 18; num++) {
        const numBtn = document.getElementById(`numBtn${num}`);
        if (numBtn && numBtn.classList.contains('dice-strategy-selected')) {
            numBtn.classList.remove('dice-strategy-selected');
        }
    }
    
    if (selectedDice1 !== null && selectedDice2 !== null && selectedDice3 !== null) {
        const total = selectedDice1 + selectedDice2 + selectedDice3;
        
        // Kiểm tra 3 mặt giống nhau (Bảo)
        const isBao = selectedDice1 === selectedDice2 && selectedDice2 === selectedDice3;
        let baoWarning = '';
        
        if (isBao) {
            if (total <= 9) {
                baoWarning = '<br><span style="font-size: 18px; color: #4ecdc4; font-weight: bold;">⚠️ BẢO XỈU - Hoàn tiền Xỉu</span>';
            } else if (total >= 12) {
                baoWarning = '<br><span style="font-size: 18px; color: #ff6b6b; font-weight: bold;">⚠️ BẢO TÀI - Hoàn tiền Tài</span>';
            }
        }
        
        let resultType = '';
        if (total >= 3 && total <= 10) {
            resultType = 'XỈU';
        } else if (total >= 11 && total <= 18) {
            resultType = 'TÀI';
        }
        
        const parity = total % 2 === 0 ? 'CHẴN' : 'LẺ';
        
        resultDisplay.style.display = 'block';
        resultText.innerHTML = `
            🎲 ${selectedDice1} + ${selectedDice2} + ${selectedDice3} = <span style="font-size: 24px; color: #ffd700;">${total}</span><br>
            <span style="font-size: 20px;">${resultType} - ${parity}</span>${baoWarning}
        `;
        
        const numBtn = document.getElementById(`numBtn${total}`);
        if (numBtn) {
            numBtn.classList.add('dice-strategy-selected');
        }
        
        selectNumberFromDice(total);
    } else {
        resultDisplay.style.display = 'none';
        resultText.textContent = 'Chưa chọn đủ 3 xí ngầu';
    }
}

function selectNumberFromDice(number) {
    selectedResultNumber = number;
    
    document.querySelectorAll('.number-cell').forEach(cell => {
        cell.classList.remove('selected');
    });
    
    const targetButton = Array.from(document.querySelectorAll('.number-cell')).find(btn => {
        const text = btn.textContent.replace(/\d+/g, '').trim();
        const num = parseInt(btn.textContent.match(/\d+/)[0]);
        return num === number;
    });
    
    if (targetButton) {
        targetButton.classList.add('selected');
    }
    
    const announceBtn = document.getElementById('announceBtn');
    announceBtn.disabled = false;
    announceBtn.classList.remove('announce-default');
    announceBtn.classList.add('announce-ready');
}

function selectNumber(number) {
    hapticFeedback(15);
    selectedResultNumber = number;
    
    document.querySelectorAll('.number-cell').forEach(cell => {
        cell.classList.remove('selected');
    });
    
    if (event && event.target) {
        event.target.classList.add('selected');
    }
    
    let resultType = '';
    let resultText = '';
    
    if (number >= 3 && number <= 10) {
        resultType = 'Xỉu';
        resultText = `Số ${number} - XỈU`;
    } else if (number >= 11 && number <= 18) {
        resultType = 'Tài';
        resultText = `Số ${number} - TÀI`;
    } else {
        resultText = `Số ${number}`;
    }
    
    if (number % 2 === 0) {
        resultText += ' (Chẵn)';
    } else {
        resultText += ' (Lẻ)';
    }
    
    const announceBtn = document.getElementById('announceBtn');
    announceBtn.disabled = false;
    announceBtn.classList.remove('announce-default');
    announceBtn.classList.add('announce-ready');
}

function announceSelectedNumber(fromTimeline = false) {
    hapticFeedback(30);
    console.log('📢 CÔNG BỐ được bấm! Số đã chọn:', selectedResultNumber);
    
    // TỰ ĐỘNG MỞ CỬA VÁN MỚI SAU KHI CÔNG BỐ (Nếu được bật)
    // Chế độ này giúp game chạy liên tục
    const autoCloseCheckbox = document.getElementById('autoCloseAfterAnnounce');
    const autoCloseEnabled = autoCloseCheckbox && autoCloseCheckbox.checked;

    if (!selectedResultNumber) {
        alert('Vui lòng chọn số trước!');
        return;
    }
    
    const announceBtn = document.getElementById('announceBtn');
    announceBtn.classList.remove('announce-ready');
    announceBtn.classList.add('button-activated');
    setTimeout(() => {
        announceBtn.classList.remove('button-activated');
    }, 2000);
    
    let result = '';
    if (selectedResultNumber >= 3 && selectedResultNumber <= 10) {
        result = 'Xỉu';
    } else if (selectedResultNumber >= 11 && selectedResultNumber <= 18) {
        result = 'Tài';
    }
    
    const isEven = selectedResultNumber % 2 === 0;
    const parity = isEven ? 'Chẵn' : 'Lẻ';
    
    stopVideoFreeze();
    console.log('🎬 Video UNFREEZE - công bố kết quả NGAY LẬP TỨC');
    
    setTimeout(() => {
        console.log('⏰ Công bố kết quả NGAY - KHÔNG TRỄ');
        
        authFetch('/api/result', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                result: result,
                number: selectedResultNumber,
                parity: parity,
                dice1: selectedDice1,
                dice2: selectedDice2,
                dice3: selectedDice3
            })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                const video = document.getElementById('adminCamera');
                if (video && video.paused) {
                    video.play();
                }
                
                document.getElementById('taiAmount').textContent = '0';
                document.getElementById('xiuAmount').textContent = '0';
                document.getElementById('chanAmount').textContent = '0';
                document.getElementById('leAmount').textContent = '0';
                document.getElementById('totalAmount').textContent = '0';
                
                // Reset số tiền trên các nút số
                for (let num = 3; num <= 18; num++) {
                    const amountDiv = document.getElementById(`numAmount${num}`);
                    if (amountDiv) {
                        amountDiv.style.display = 'none';
                    }
                    const numBtn = document.getElementById(`numBtn${num}`);
                    if (numBtn) {
                        numBtn.classList.remove('dice-strategy-selected');
                    }
                }
                
                selectedResultNumber = null;
                
                document.querySelectorAll('.number-cell').forEach(cell => {
                    cell.classList.remove('selected');
                });
                
                const announceBtn = document.getElementById('announceBtn');
                announceBtn.disabled = true;
                announceBtn.classList.remove('announce-ready');
                announceBtn.classList.add('announce-default');
                
                loadPendingBets();
                loadHistory();
                
                // ⏰ MỞ CỬA NGAY LẬP TỨC sau khi công bố
                const delayBeforeNextRound = 0; // Đã đổi về 0 để không còn trễ ván mới
                
                console.log(`⏰ Chờ ${delayBeforeNextRound/1000} giây trước khi mở cửa ván mới`);
                
                const autoCloseCheckbox = document.getElementById('autoCloseAfterAnnounce');
                const autoCloseEnabled = autoCloseCheckbox && autoCloseCheckbox.checked;
                
                // Tính thời gian từ timeline nếu có (KHÔNG phụ thuộc fromTimeline)
                let calculatedDuration = null;
                const adminVideo = document.getElementById('adminVideo');
                if (timelineMarkers && timelineMarkers.length > 0 && adminVideo && adminVideo.currentTime) {
                    const currentTime = Math.round(adminVideo.currentTime);
                    const nextCloseMarker = timelineMarkers.find(m => 
                        m.type === 'close' && m.time > currentTime
                    );
                    if (nextCloseMarker) {
                        calculatedDuration = Math.max(1, nextCloseMarker.time - currentTime);
                        console.log(`📅 Timeline: hiện tại (${currentTime}s) → close (${nextCloseMarker.time}s) = ${calculatedDuration}s`);
                        console.log(`🔒 Người chơi sẽ tự động khóa nút sau ${calculatedDuration - 1}s (trước ngưng cửa 1s)`);
                    } else {
                        console.warn(`⚠️ Không tìm thấy sự kiện 'close' sau ${currentTime}s`);
                    }
                }
                
                if (autoCloseEnabled) {
                    const delayInput = document.getElementById('autoCloseDelaySeconds');
                    const delaySeconds = delayInput ? parseInt(delayInput.value) : 5;
                    
                    console.log(`⏱️ Sẽ tự động mở cửa ván mới sau ${delaySeconds}s (chờ xem kết quả)`);
                    
                    // Mở cửa sau khi chờ người chơi xem kết quả
                    setTimeout(() => {
                        console.log('🔄 Tự động mở cửa ván mới sau khi công bố');
                        openBetting(fromTimeline, calculatedDuration);
                        if (video && video.paused) {
                            video.play();
                        }
                    }, delaySeconds * 1000);
                } else {
                    // Không bật tự động - vẫn chờ để tránh chồng chéo ván cược
                    setTimeout(() => {
                        console.log('🔄 Mở cửa ván mới sau khi công bố');
                        openBetting(fromTimeline, calculatedDuration);
                        if (video && video.paused) {
                            video.play();
                        }
                    }, delayBeforeNextRound);
                }
            }
        });
    }, 0);
}

function resetGameState() {
    if (!confirm('⚙️ Làm mới chương trình?\n\n❌ XÓA SẠCH lịch sử vòng tròn đỏ/xanh\n❌ Hủy tất cả cược đang chờ\n✅ Reset toàn bộ về trạng thái mới')) {
        return;
    }
    
    hapticFeedback(30);
    
    // Bước 1: Hủy tất cả cược đang chờ
    authFetch('/api/cancel-all-pending-bets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            // Bước 2: Xóa lịch sử roadmap (vòng tròn đỏ/xanh)
            return authFetch('/api/reset-roadmap-history', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
        } else {
            throw new Error('Lỗi khi hủy cược');
        }
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            // Reset hiển thị
            document.getElementById('taiAmount').textContent = '0';
            document.getElementById('xiuAmount').textContent = '0';
            document.getElementById('chanAmount').textContent = '0';
            document.getElementById('leAmount').textContent = '0';
            document.getElementById('totalAmount').textContent = '0';
            
            // Reset số tiền trên các nút số
            for (let num = 3; num <= 18; num++) {
                const amountDiv = document.getElementById(`numAmount${num}`);
                if (amountDiv) {
                    amountDiv.style.display = 'none';
                }
            }
            
            // Load lại dữ liệu
            loadPendingBets();
            loadStats();
            loadHistory();
            
            // Mở cửa để sẵn sàng cho ván mới
            setTimeout(() => {
                openBetting();
            }, 100);
            
            alert('✅ Đã làm mới hoàn toàn! Lịch sử vòng tròn đã được xóa sạch.');
        } else {
            alert('❌ Lỗi khi xóa lịch sử!');
        }
    })
    .catch(err => {
        console.error('Lỗi:', err);
        alert('❌ Lỗi kết nối khi làm mới!');
    });
}

function refundAllBets() {
    hapticFeedback(25);
    const refundBtn = event.target;
    
    refundBtn.classList.add('button-activated');
    setTimeout(() => {
        refundBtn.classList.remove('button-activated');
    }, 300);
    
    authFetch('/api/cancel-all-pending-bets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            loadPendingBets();
            loadStats();
            // Tự động mở cửa sau khi hoàn tiền
            setTimeout(() => {
                openBetting();
            }, 100);
        } else {
            alert('❌ Lỗi khi hoàn tiền!');
        }
    })
    .catch(err => {
        alert('❌ Lỗi kết nối khi hoàn tiền!');
    });
}

function announceResult(result) {
    authFetch('/api/result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ result })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            const video = document.getElementById('adminCamera');
            if (video && video.paused) {
                video.play();
            }
            
            document.getElementById('taiAmount').textContent = '0';
            document.getElementById('xiuAmount').textContent = '0';
            document.getElementById('chanAmount').textContent = '0';
            document.getElementById('leAmount').textContent = '0';
            document.getElementById('totalAmount').textContent = '0';
            
            // Reset số tiền trên các nút số
            for (let num = 3; num <= 18; num++) {
                const amountDiv = document.getElementById(`numAmount${num}`);
                if (amountDiv) {
                    amountDiv.style.display = 'none';
                }
            }
            
            loadPendingBets();
            loadHistory();
            
            setTimeout(() => {
                if (video && video.paused) {
                    video.play();
                }
            }, 100);
        }
    });
}

function createPlayer() {
    const nickname = document.getElementById('newPlayerNickname').value.trim();
    const password = document.getElementById('newPlayerPassword').value;
    const initialBalance = parseInt(document.getElementById('newPlayerBalance').value);
    
    if (!nickname) {
        alert('Vui lòng nhập tên người chơi');
        return;
    }
    
    if (!password) {
        alert('Vui lòng nhập mật khẩu cho người chơi');
        return;
    }
    
    if (password.length < 4) {
        alert('Mật khẩu phải có ít nhất 4 ký tự');
        return;
    }
    
    authFetch('/api/create-player', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname, password, initialBalance })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            showPlayerLink(data.playerLink, data.playerCode, data.password, data.playerId);
            document.getElementById('newPlayerNickname').value = '';
            document.getElementById('newPlayerPassword').value = '';
            document.getElementById('newPlayerBalance').value = '1000000';
            loadPlayers();
            loadPlayersInModal();
        } else {
            alert(data.message);
        }
    });
}

function showPlayerLink(link, username, password, playerId) {
    const linkContainer = document.querySelector('.player-link-compact');
    const linkInput = document.getElementById('playerLink');
    
    linkInput.value = link;
    linkContainer.style.display = 'flex';
    
    let message = `✅ Tạo người chơi thành công!\n\n`;
    message += `🆔 ID Người Chơi: ${playerId}\n`;
    message += `👤 Username: ${username}\n`;
    message += `🔑 Mật khẩu: ${password}\n\n`;
    message += `🔗 Link đăng nhập riêng:\n${link}\n\n`;
    message += `📝 Gửi link này cho người chơi để họ đăng nhập!`;
    
    alert(message);
}

function loadPlayers() {
    authFetch('/api/players')
        .then(res => res.json())
        .then(data => {
            const container = document.getElementById('playersList');
            
            if (!data.success || data.players.length === 0) {
                container.innerHTML = '<p style="color: #888;">Chưa có người chơi nào</p>';
                return;
            }
            
            container.innerHTML = data.players.map(player => {
                const currentDomain = window.location.origin;
                const playerLink = player.playerId ? `${currentDomain}/player/${player.playerId}` : 'N/A';
                
                return `
                <div class="player-card">
                    <div class="player-info-row">
                        <strong>👤 ${player.nickname || player.username}</strong>
                        <span class="player-balance">💰 ${player.balance.toLocaleString()}</span>
                    </div>
                    ${player.playerId ? `
                        <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 10px; border-radius: 8px; margin: 10px 0; text-align: center;">
                            <div style="font-size: 12px; opacity: 0.9;">MÃ NGƯỜI CHƠI</div>
                            <div style="font-size: 20px; font-weight: bold; letter-spacing: 2px;">${player.playerId}</div>
                        </div>
                    ` : ''}
                    <div class="player-credentials">
                        ${player.playerId ? `
                            <div class="credential-item" style="background: #e8f5e9;">
                                <span style="color: #2e7d32; font-weight: bold;">🔗 Link riêng:</span>
                                <input type="text" value="${playerLink}" readonly onclick="this.select()" style="font-size: 11px; color: #1565c0;">
                                <button onclick="copyText('${playerLink}')" class="copy-btn" style="background: #4caf50;">📋</button>
                            </div>
                        ` : ''}
                        <div class="credential-item">
                            <span>Username:</span>
                            <input type="text" value="${player.username}" readonly onclick="this.select()">
                            <button onclick="copyText('${player.username}')" class="copy-btn">📋</button>
                        </div>
                        <div class="credential-item">
                            <span>Password:</span>
                            <input type="text" value="${player.password}" readonly onclick="this.select()">
                            <button onclick="copyText('${player.password}')" class="copy-btn">📋</button>
                        </div>
                        ${player.playerCode ? `
                            <div class="credential-item">
                                <span>Mã Code:</span>
                                <input type="text" value="${player.playerCode}" readonly onclick="this.select()">
                                <button onclick="copyText('${player.playerCode}')" class="copy-btn">📋</button>
                            </div>
                        ` : ''}
                    </div>
                    <div class="player-stats" style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 5px; margin: 10px 0; font-size: 12px;">
                        <div style="background: #e3f2fd; padding: 5px; border-radius: 5px; text-align: center;">
                            <div style="color: #1976d2;">Tổng cược</div>
                            <div style="font-weight: bold;">${player.stats.totalBets}</div>
                        </div>
                        <div style="background: #e8f5e9; padding: 5px; border-radius: 5px; text-align: center;">
                            <div style="color: #388e3c;">Thắng</div>
                            <div style="font-weight: bold;">${player.stats.wonBets}</div>
                        </div>
                        <div style="background: #ffebee; padding: 5px; border-radius: 5px; text-align: center;">
                            <div style="color: #d32f2f;">Thua</div>
                            <div style="font-weight: bold;">${player.stats.lostBets}</div>
                        </div>
                    </div>
                    <div class="player-actions">
                        <button onclick="editPlayer('${player.id}', '${player.username}', '${player.password}', ${player.balance})" class="action-btn" style="background: #2196F3;">✏️ Sửa</button>
                        <button onclick="viewPlayerHistory('${player.id}', '${player.nickname || player.username}')" class="action-btn" style="background: #9C27B0;">📜 Lịch sử</button>
                        <button onclick="depositToPlayer('${player.id}')" class="action-btn">💰 Nạp</button>
                        <button onclick="withdrawFromPlayer('${player.id}')" class="action-btn">💸 Rút</button>
                        <button onclick="deletePlayer('${player.id}', '${player.nickname || player.username}')" class="action-btn" style="background: #f44336;">🗑️ Xóa</button>
                    </div>
                </div>
                `;
            }).join('');
        });
}

function copyText(text) {
    navigator.clipboard.writeText(text).then(() => {
        alert('Đã copy: ' + text);
    }).catch(() => {
        const input = document.createElement('input');
        input.value = text;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
        alert('Đã copy: ' + text);
    });
}

function editPlayer(id, username, password, balance) {
    document.getElementById('editPlayerId').value = id;
    document.getElementById('editPlayerUsername').value = username;
    document.getElementById('editPlayerPassword').value = password;
    document.getElementById('editPlayerBalance').value = balance;
    document.getElementById('editPlayerModal').style.display = 'flex';
}

function closeEditModal() {
    document.getElementById('editPlayerModal').style.display = 'none';
}

function openPlayerManagement() {
    document.getElementById('playerManagementModal').style.display = 'flex';
    loadPlayersInModal();
}

function closePlayerManagement() {
    document.getElementById('playerManagementModal').style.display = 'none';
}

function openPaymentManagement() {
    document.getElementById('paymentManagementModal').style.display = 'flex';
    loadPaymentConfig();
    switchPaymentTab('config');
}

function closePaymentManagement() {
    document.getElementById('paymentManagementModal').style.display = 'none';
}

function switchPaymentTab(tabName) {
    document.getElementById('paymentConfigTab').style.display = 'none';
    document.getElementById('paymentDepositsTab').style.display = 'none';
    document.getElementById('paymentWithdrawsTab').style.display = 'none';
    
    document.getElementById('paymentTabConfig').style.background = '#666';
    document.getElementById('paymentTabDeposits').style.background = '#666';
    document.getElementById('paymentTabWithdraws').style.background = '#666';
    
    if (tabName === 'config') {
        document.getElementById('paymentConfigTab').style.display = 'block';
        document.getElementById('paymentTabConfig').style.background = '#4CAF50';
        loadPaymentConfig();
    } else if (tabName === 'deposits') {
        document.getElementById('paymentDepositsTab').style.display = 'block';
        document.getElementById('paymentTabDeposits').style.background = '#4CAF50';
        loadDepositRequests();
    } else if (tabName === 'withdraws') {
        document.getElementById('paymentWithdrawsTab').style.display = 'block';
        document.getElementById('paymentTabWithdraws').style.background = '#FF9800';
        loadWithdrawRequests();
    }
}

function previewQRCode(input) {
    if (input.files && input.files[0]) {
        const reader = new FileReader();
        reader.onload = function(e) {
            const preview = document.getElementById('qrPreview');
            const img = document.getElementById('qrPreviewImg');
            img.src = e.target.result;
            preview.style.display = 'block';
        };
        reader.readAsDataURL(input.files[0]);
    }
}

function loadPaymentConfig() {
    fetch('/api/payment-config')
        .then(res => res.json())
        .then(data => {
            if (data.success && data.config) {
                const config = data.config;
                if (config.deposit) {
                    document.getElementById('depositBankName').value = config.deposit.bankName || '';
                    document.getElementById('depositAccountNumber').value = config.deposit.accountNumber || '';
                    document.getElementById('depositAccountName').value = config.deposit.accountName || '';
                    document.getElementById('depositQRCode').value = config.deposit.qrCode || '';
                    document.getElementById('depositNotice').value = config.deposit.notice || '';
                    
                    const fileInput = document.getElementById('depositQRCodeFile');
                    const preview = document.getElementById('qrPreview');
                    const img = document.getElementById('qrPreviewImg');
                    
                    fileInput.value = '';
                    
                    if (config.deposit.qrCode) {
                        img.src = config.deposit.qrCode;
                        preview.style.display = 'block';
                    } else {
                        preview.style.display = 'none';
                    }
                }
                if (config.withdraw) {
                    document.getElementById('withdrawNotice').value = config.withdraw.notice || '';
                }
            }
        })
        .catch(err => console.error('Error loading payment config:', err));
}

async function savePaymentConfig() {
    const fileInput = document.getElementById('depositQRCodeFile');
    let qrCodeUrl = document.getElementById('depositQRCode').value;
    
    if (fileInput.files && fileInput.files.length > 0) {
        const formData = new FormData();
        formData.append('qrcode', fileInput.files[0]);
        
        try {
            const uploadRes = await authFetch('/api/upload-qrcode', {
                method: 'POST',
                body: formData
            });
            
            if (!uploadRes.ok) {
                const errorData = await uploadRes.json();
                alert('❌ Lỗi khi upload QR code: ' + (errorData.message || 'Unknown error'));
                return;
            }
            
            const uploadData = await uploadRes.json();
            if (uploadData.success && uploadData.url) {
                qrCodeUrl = uploadData.url;
                document.getElementById('depositQRCode').value = qrCodeUrl;
            } else {
                alert('❌ Lỗi khi upload QR code: ' + (uploadData.message || 'Invalid response'));
                return;
            }
        } catch (err) {
            console.error('Error uploading QR code:', err);
            alert('❌ Lỗi khi upload QR code: ' + err.message);
            return;
        }
    }
    
    const depositConfig = {
        bankName: document.getElementById('depositBankName').value,
        accountNumber: document.getElementById('depositAccountNumber').value,
        accountName: document.getElementById('depositAccountName').value,
        qrCode: qrCodeUrl,
        notice: document.getElementById('depositNotice').value
    };
    
    const withdrawConfig = {
        notice: document.getElementById('withdrawNotice').value
    };
    
    try {
        const res = await authFetch('/api/payment-config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ depositConfig, withdrawConfig })
        });
        
        const data = await res.json();
        if (data.success) {
            alert('✅ Đã lưu cấu hình thành công!');
            fileInput.value = '';
            loadPaymentConfig();
        } else {
            alert('❌ Lỗi khi lưu cấu hình: ' + (data.message || 'Unknown error'));
        }
    } catch (err) {
        console.error('Error saving payment config:', err);
        alert('❌ Lỗi khi lưu cấu hình: ' + err.message);
    }
}

function loadDepositRequests() {
    authFetch('/api/deposit-requests')
        .then(res => res.json())
        .then(data => {
            const container = document.getElementById('depositRequestsList');
            
            if (!data.success || !data.requests || data.requests.length === 0) {
                container.innerHTML = '<p style="color: #888; text-align: center; padding: 20px;">Chưa có yêu cầu nạp tiền nào</p>';
                return;
            }
            
            container.innerHTML = data.requests.map(req => {
                const statusColor = req.status === 'pending' ? '#FF9800' : (req.status === 'approved' ? '#4CAF50' : '#f44336');
                const statusText = req.status === 'pending' ? 'Chờ duyệt' : (req.status === 'approved' ? 'Đã duyệt' : 'Đã từ chối');
                
                return `
                    <div style="background: #f5f5f5; padding: 15px; border-radius: 8px; margin-bottom: 15px; border-left: 4px solid ${statusColor};">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                            <div>
                                <strong style="font-size: 16px;">👤 ${req.userName}</strong>
                                <div style="color: #666; font-size: 13px; margin-top: 5px;">ID: ${req.userId}</div>
                            </div>
                            <div style="text-align: right;">
                                <div style="font-size: 18px; font-weight: bold; color: #4CAF50;">+${req.amount.toLocaleString()} VND</div>
                                <div style="color: ${statusColor}; font-weight: bold; font-size: 13px; margin-top: 5px;">${statusText}</div>
                            </div>
                        </div>
                        ${req.transferNote ? `
                            <div style="background: white; padding: 10px; border-radius: 5px; margin-bottom: 10px;">
                                <div style="color: #666; font-size: 12px;">Ghi chú chuyển khoản:</div>
                                <div style="color: #333; font-size: 14px; font-weight: bold;">${req.transferNote}</div>
                            </div>
                        ` : ''}
                        <div style="color: #666; font-size: 12px; margin-bottom: 10px;">
                            📅 ${new Date(req.timestamp).toLocaleString('vi-VN')}
                        </div>
                        ${req.status === 'pending' ? `
                            <div style="display: flex; gap: 10px; margin-top: 10px;">
                                <button onclick="approveDepositRequest('${req.id}', true)" style="flex: 1; background: #4CAF50; padding: 10px; border: none; border-radius: 5px; color: white; cursor: pointer; font-weight: bold;">✅ Duyệt</button>
                                <button onclick="approveDepositRequest('${req.id}', false)" style="flex: 1; background: #f44336; padding: 10px; border: none; border-radius: 5px; color: white; cursor: pointer; font-weight: bold;">❌ Từ chối</button>
                            </div>
                        ` : ''}
                    </div>
                `;
            }).join('');
        })
        .catch(err => {
            console.error('Error loading deposit requests:', err);
            document.getElementById('depositRequestsList').innerHTML = '<p style="color: #f44336;">Lỗi khi tải danh sách</p>';
        });
}

function loadWithdrawRequests() {
    authFetch('/api/withdraw-requests')
        .then(res => res.json())
        .then(data => {
            const container = document.getElementById('withdrawRequestsList');
            
            if (!data.success || !data.requests || data.requests.length === 0) {
                container.innerHTML = '<p style="color: #888; text-align: center; padding: 20px;">Chưa có yêu cầu rút tiền nào</p>';
                return;
            }
            
            container.innerHTML = data.requests.map(req => {
                const statusColor = req.status === 'pending' ? '#FF9800' : (req.status === 'approved' ? '#4CAF50' : '#f44336');
                const statusText = req.status === 'pending' ? 'Chờ duyệt' : (req.status === 'approved' ? 'Đã duyệt' : 'Đã từ chối');
                
                return `
                    <div style="background: #f5f5f5; padding: 15px; border-radius: 8px; margin-bottom: 15px; border-left: 4px solid ${statusColor};">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                            <div>
                                <strong style="font-size: 16px;">👤 ${req.userName}</strong>
                                <div style="color: #666; font-size: 13px; margin-top: 5px;">ID: ${req.userId}</div>
                            </div>
                            <div style="text-align: right;">
                                <div style="font-size: 18px; font-weight: bold; color: #f44336;">-${req.amount.toLocaleString()} VND</div>
                                <div style="color: ${statusColor}; font-weight: bold; font-size: 13px; margin-top: 5px;">${statusText}</div>
                            </div>
                        </div>
                        <div style="background: white; padding: 10px; border-radius: 5px; margin-bottom: 10px;">
                            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                                <div>
                                    <div style="color: #666; font-size: 12px;">Ngân hàng:</div>
                                    <div style="color: #333; font-size: 14px; font-weight: bold;">${req.bankName}</div>
                                </div>
                                <div>
                                    <div style="color: #666; font-size: 12px;">Số tài khoản:</div>
                                    <div style="color: #333; font-size: 14px; font-weight: bold;">${req.accountNumber}</div>
                                </div>
                            </div>
                            <div style="margin-top: 10px;">
                                <div style="color: #666; font-size: 12px;">Chủ tài khoản:</div>
                                <div style="color: #333; font-size: 14px; font-weight: bold;">${req.accountName}</div>
                            </div>
                        </div>
                        <div style="color: #666; font-size: 12px; margin-bottom: 10px;">
                            📅 ${new Date(req.timestamp).toLocaleString('vi-VN')}
                        </div>
                        ${req.status === 'pending' ? `
                            <div style="display: flex; gap: 10px; margin-top: 10px;">
                                <button onclick="approveWithdrawRequest('${req.id}', true)" style="flex: 1; background: #4CAF50; padding: 10px; border: none; border-radius: 5px; color: white; cursor: pointer; font-weight: bold;">✅ Duyệt</button>
                                <button onclick="approveWithdrawRequest('${req.id}', false)" style="flex: 1; background: #f44336; padding: 10px; border: none; border-radius: 5px; color: white; cursor: pointer; font-weight: bold;">❌ Từ chối</button>
                            </div>
                        ` : ''}
                    </div>
                `;
            }).join('');
        })
        .catch(err => {
            console.error('Error loading withdraw requests:', err);
            document.getElementById('withdrawRequestsList').innerHTML = '<p style="color: #f44336;">Lỗi khi tải danh sách</p>';
        });
}

function approveDepositRequest(requestId, approved) {
    if (!confirm(approved ? 'Xác nhận duyệt yêu cầu nạp tiền?' : 'Xác nhận từ chối yêu cầu nạp tiền?')) {
        return;
    }
    
    authFetch('/api/approve-deposit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, approved })
    })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                alert(approved ? '✅ Đã duyệt yêu cầu nạp tiền!' : '❌ Đã từ chối yêu cầu');
                loadDepositRequests();
            } else {
                alert('❌ Lỗi: ' + (data.message || 'Không thể xử lý yêu cầu'));
            }
        })
        .catch(err => {
            console.error('Error approving deposit:', err);
            alert('❌ Lỗi khi xử lý yêu cầu');
        });
}

function approveWithdrawRequest(requestId, approved) {
    if (!confirm(approved ? 'Xác nhận duyệt yêu cầu rút tiền?' : 'Xác nhận từ chối yêu cầu rút tiền?')) {
        return;
    }
    
    authFetch('/api/approve-withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, approved })
    })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                alert(approved ? '✅ Đã duyệt yêu cầu rút tiền!' : '❌ Đã từ chối yêu cầu');
                loadWithdrawRequests();
            } else {
                alert('❌ Lỗi: ' + (data.message || 'Không thể xử lý yêu cầu'));
            }
        })
        .catch(err => {
            console.error('Error approving withdraw:', err);
            alert('❌ Lỗi khi xử lý yêu cầu');
        });
}

function loadPlayersInModal() {
    authFetch('/api/players')
        .then(res => res.json())
        .then(data => {
            const container = document.getElementById('playersListModal');
            
            if (!data.success || data.players.length === 0) {
                container.innerHTML = '<p style="color: #888;">Chưa có người chơi nào</p>';
                return;
            }
            
            container.innerHTML = data.players.map(player => {
                const currentDomain = window.location.origin;
                const playerLink = player.playerId ? `${currentDomain}/player/${player.playerId}` : 'N/A';
                
                return `
                <div class="player-card">
                    <div class="player-info-row">
                        <strong>👤 ${player.nickname || player.username}</strong>
                        <span class="player-balance">💰 ${player.balance.toLocaleString()}</span>
                    </div>
                    ${player.playerId ? `
                        <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 10px; border-radius: 8px; margin: 10px 0; text-align: center;">
                            <div style="font-size: 12px; opacity: 0.9;">MÃ NGƯỜI CHƠI</div>
                            <div style="font-size: 20px; font-weight: bold; letter-spacing: 2px;">${player.playerId}</div>
                        </div>
                    ` : ''}
                    <div class="player-credentials">
                        ${player.playerId ? `
                            <div class="credential-item" style="background: #e8f5e9;">
                                <span style="color: #2e7d32; font-weight: bold;">🔗 Link riêng:</span>
                                <input type="text" value="${playerLink}" readonly onclick="this.select()" style="font-size: 11px; color: #1565c0;">
                                <button onclick="copyText('${playerLink}')" class="copy-btn" style="background: #4caf50;">📋</button>
                            </div>
                        ` : ''}
                        <div class="credential-item">
                            <span>Username:</span>
                            <input type="text" value="${player.username}" readonly onclick="this.select()">
                            <button onclick="copyText('${player.username}')" class="copy-btn">📋</button>
                        </div>
                        <div class="credential-item">
                            <span>Password:</span>
                            <input type="text" value="${player.password}" readonly onclick="this.select()">
                            <button onclick="copyText('${player.password}')" class="copy-btn">📋</button>
                        </div>
                        ${player.playerCode ? `
                            <div class="credential-item">
                                <span>Mã Code:</span>
                                <input type="text" value="${player.playerCode}" readonly onclick="this.select()">
                                <button onclick="copyText('${player.playerCode}')" class="copy-btn">📋</button>
                            </div>
                        ` : ''}
                    </div>
                    <div class="player-stats" style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 5px; margin: 10px 0; font-size: 12px;">
                        <div style="background: #e3f2fd; padding: 5px; border-radius: 5px; text-align: center;">
                            <div style="color: #1976d2;">Tổng cược</div>
                            <div style="font-weight: bold;">${player.stats.totalBets}</div>
                        </div>
                        <div style="background: #e8f5e9; padding: 5px; border-radius: 5px; text-align: center;">
                            <div style="color: #388e3c;">Thắng</div>
                            <div style="font-weight: bold;">${player.stats.wonBets}</div>
                        </div>
                        <div style="background: #ffebee; padding: 5px; border-radius: 5px; text-align: center;">
                            <div style="color: #d32f2f;">Thua</div>
                            <div style="font-weight: bold;">${player.stats.lostBets}</div>
                        </div>
                    </div>
                    <div class="player-actions">
                        <button onclick="editPlayer('${player.id}', '${player.username}', '${player.password}', ${player.balance})" class="action-btn" style="background: #2196F3;">✏️ Sửa</button>
                        <button onclick="viewPlayerHistory('${player.id}', '${player.nickname || player.username}')" class="action-btn" style="background: #9C27B0;">📜 Lịch sử</button>
                        <button onclick="depositToPlayer('${player.id}')" class="action-btn">💰 Nạp</button>
                        <button onclick="withdrawFromPlayer('${player.id}')" class="action-btn">💸 Rút</button>
                        <button onclick="deletePlayer('${player.id}', '${player.nickname || player.username}')" class="action-btn" style="background: #f44336;">🗑️ Xóa</button>
                    </div>
                </div>
                `;
            }).join('');
        });
}

function updatePlayer() {
    const playerId = document.getElementById('editPlayerId').value;
    const username = document.getElementById('editPlayerUsername').value;
    const password = document.getElementById('editPlayerPassword').value;
    const balance = document.getElementById('editPlayerBalance').value;
    
    if (!username) {
        alert('Vui lòng nhập tên đăng nhập');
        return;
    }
    
    authFetch('/api/update-player', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId, username, password, balance })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            alert('Cập nhật thành công!');
            closeEditModal();
            loadPlayers();
            loadPlayersInModal();
        } else {
            alert(data.message || 'Cập nhật thất bại');
        }
    });
}

function depositToPlayer(playerId) {
    const amount = prompt('Nhập số tiền nạp:');
    if (amount && !isNaN(amount) && parseInt(amount) > 0) {
        authFetch('/api/deposit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: playerId, amount: parseInt(amount) })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                alert('✅ Nạp tiền thành công!\n💰 Số tiền: ' + parseInt(amount).toLocaleString() + ' VNĐ');
                loadPlayersInModal();
                loadPlayers();
                loadTransactions();
            } else {
                alert('❌ Nạp tiền thất bại: ' + (data.message || 'Lỗi không xác định'));
            }
        })
        .catch(error => {
            console.error('Deposit error:', error);
            alert('❌ Lỗi kết nối: Không thể nạp tiền. Vui lòng thử lại.\n' + error.message);
        });
    } else if (amount) {
        alert('⚠️ Vui lòng nhập số tiền hợp lệ');
    }
}


function withdrawFromPlayer(playerId) {
    const amount = prompt('Nhập số tiền rút:');
    if (amount && !isNaN(amount) && parseInt(amount) > 0) {
        authFetch('/api/withdraw', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: playerId, amount: parseInt(amount) })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                alert('✅ Rút tiền thành công!\n💸 Số tiền: ' + parseInt(amount).toLocaleString() + ' VNĐ');
                loadPlayersInModal();
                loadPlayers();
                loadTransactions();
            } else {
                alert('❌ Rút tiền thất bại: ' + (data.message || 'Lỗi không xác định'));
            }
        })
        .catch(error => {
            console.error('Withdraw error:', error);
            alert('❌ Lỗi kết nối: Không thể rút tiền. Vui lòng thử lại.\n' + error.message);
        });
    } else if (amount) {
        alert('⚠️ Vui lòng nhập số tiền hợp lệ');
    }
}

function deletePlayer(playerId, playerName) {
    if (!confirm(`⚠️ Bạn có chắc chắn muốn xóa người chơi "${playerName}"?\n\nThao tác này sẽ xóa:\n- Tài khoản người chơi\n- Tất cả lịch sử cược\n- Tất cả giao dịch\n\nKhông thể hoàn tác!`)) {
        return;
    }
    
    authFetch('/api/delete-player', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            alert('✅ Đã xóa người chơi thành công!\n👤 ' + playerName);
            loadPlayersInModal();
            loadPlayers();
            loadTransactions();
        } else {
            alert('❌ Xóa thất bại: ' + (data.message || 'Lỗi không xác định'));
        }
    })
    .catch(error => {
        console.error('Delete player error:', error);
        alert('❌ Lỗi kết nối: Không thể xóa người chơi. Vui lòng thử lại.\n' + error.message);
    });
}

function viewPlayerHistory(playerId, playerName) {
    const fullscreenElement = document.getElementById('historyFullscreen');
    fullscreenElement.classList.add('active');
    
    loadHistoryFullscreen(playerId, playerName);
}

function closePlayerHistory() {
    document.getElementById('playerHistoryModal').style.display = 'none';
}

function createSpecialPlayer() {
    const playerName = document.getElementById('newSpecialPlayerName').value.trim().toLowerCase();
    const password = document.getElementById('newSpecialPlayerPassword').value;
    const initialBalance = parseInt(document.getElementById('newSpecialPlayerBalance').value);
    
    if (!playerName) {
        alert('Vui lòng nhập tên trang (ví dụ: nguoi1, nguoi2...)');
        return;
    }
    
    if (!/^[a-z0-9]+$/.test(playerName)) {
        alert('Tên trang chỉ được chứa chữ thường và số (không dấu, không khoảng trắng)');
        return;
    }
    
    if (!password) {
        alert('Vui lòng nhập mật khẩu');
        return;
    }
    
    if (password.length < 4) {
        alert('Mật khẩu phải có ít nhất 4 ký tự');
        return;
    }
    
    authFetch('/api/create-special-player', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerName, password, initialBalance })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            alert(`✅ Tạo thành công!\n\n🌐 Trang: /${data.playerName}\n👤 Tên đăng nhập: ${data.playerName}\n🔑 Mật khẩu: ${password}\n💰 Số dư: ${initialBalance.toLocaleString()} VNĐ`);
            document.getElementById('newSpecialPlayerName').value = '';
            document.getElementById('newSpecialPlayerPassword').value = '';
            document.getElementById('newSpecialPlayerBalance').value = '10000000';
            loadPlayers();
            loadPlayersInModal();
        } else {
            alert(data.message || 'Tạo thất bại');
        }
    });
}

function loadPlayersToDropdowns() {
    authFetch('/api/players')
        .then(res => res.json())
        .then(data => {
            if (!data.success || data.players.length === 0) {
                return;
            }
            
            const depositSelect = document.getElementById('depositUserId');
            const withdrawSelect = document.getElementById('withdrawUserId');
            const depositSelectFull = document.getElementById('depositUserIdFullscreen');
            const withdrawSelectFull = document.getElementById('withdrawUserIdFullscreen');
            
            const optionsHTML = '<option value="">-- Chọn người chơi --</option>' + 
                data.players.map(player => {
                    const displayName = `${player.nickname || player.username} (${player.playerId || player.id}) - ${player.balance.toLocaleString()} VNĐ`;
                    return `<option value="${player.id}">${displayName}</option>`;
                }).join('');
            
            if (depositSelect) depositSelect.innerHTML = optionsHTML;
            if (withdrawSelect) withdrawSelect.innerHTML = optionsHTML;
            if (depositSelectFull) depositSelectFull.innerHTML = optionsHTML;
            if (withdrawSelectFull) withdrawSelectFull.innerHTML = optionsHTML;
        });
}

function depositMoney() {
    const userIdNormal = document.getElementById('depositUserId');
    const amountNormal = document.getElementById('depositAmount');
    const userIdFull = document.getElementById('depositUserIdFullscreen');
    const amountFull = document.getElementById('depositAmountFullscreen');
    
    const userId = (userIdFull && userIdFull.value) || (userIdNormal && userIdNormal.value) || '';
    const amount = parseInt((amountFull && amountFull.value) || (amountNormal && amountNormal.value) || '0');
    
    if (!userId || !amount) {
        alert('Vui lòng chọn người chơi và nhập số tiền');
        return;
    }
    
    authFetch('/api/deposit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, amount })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            alert('Nạp tiền thành công!');
            if (userIdNormal) userIdNormal.value = '';
            if (amountNormal) amountNormal.value = '';
            if (userIdFull) userIdFull.value = '';
            if (amountFull) amountFull.value = '';
            loadTransactions();
            loadTransactionsFullscreen();
        } else {
            alert('Nạp tiền thất bại');
        }
    });
}

function withdrawMoney() {
    const userIdNormal = document.getElementById('withdrawUserId');
    const amountNormal = document.getElementById('withdrawAmount');
    const userIdFull = document.getElementById('withdrawUserIdFullscreen');
    const amountFull = document.getElementById('withdrawAmountFullscreen');
    
    const userId = (userIdFull && userIdFull.value) || (userIdNormal && userIdNormal.value) || '';
    const amount = parseInt((amountFull && amountFull.value) || (amountNormal && amountNormal.value) || '0');
    
    if (!userId || !amount) {
        alert('Vui lòng chọn người chơi và nhập số tiền');
        return;
    }
    
    authFetch('/api/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, amount })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            alert('Rút tiền thành công!');
            if (userIdNormal) userIdNormal.value = '';
            if (amountNormal) amountNormal.value = '';
            if (userIdFull) userIdFull.value = '';
            if (amountFull) amountFull.value = '';
            loadTransactions();
            loadTransactionsFullscreen();
        } else {
            alert(data.message || 'Rút tiền thất bại');
        }
    });
}

function createSmallDiceHTML(number) {
    if (!number) return '';
    
    const dotPositions = {
        1: ['center'],
        2: ['top-left', 'bottom-right'],
        3: ['top-left', 'center', 'bottom-right'],
        4: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
        5: ['top-left', 'top-right', 'center', 'bottom-left', 'bottom-right'],
        6: ['top-left', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-right']
    };
    
    const positions = dotPositions[number] || [];
    const dotColor = (number === 1 || number === 4) ? '#dc2626' : '#000';
    
    return `
        <div style="
            width: 30px;
            height: 30px;
            background: linear-gradient(145deg, #f5fafb, #e8f4f8, #ddeef3);
            border: 1px solid rgba(200, 230, 240, 0.6);
            border-radius: 5px;
            box-shadow: 
                0 3px 0 #c8dde5,
                0 4px 8px rgba(0,0,0,0.2),
                inset 0 2px 4px rgba(255,255,255,0.9),
                inset 0 -2px 4px rgba(0,0,0,0.08),
                0 0 10px rgba(200, 230, 240, 0.4);
            display: inline-grid;
            grid-template: repeat(3, 1fr) / repeat(3, 1fr);
            padding: 4px;
            gap: 2px;
            transform: translateY(-1px);
            vertical-align: middle;
        ">
            ${positions.map(pos => {
                let gridArea = '';
                if (pos === 'top-left') gridArea = '1 / 1';
                else if (pos === 'top-right') gridArea = '1 / 3';
                else if (pos === 'center') gridArea = '2 / 2';
                else if (pos === 'middle-left') gridArea = '2 / 1';
                else if (pos === 'middle-right') gridArea = '2 / 3';
                else if (pos === 'bottom-left') gridArea = '3 / 1';
                else if (pos === 'bottom-right') gridArea = '3 / 3';
                
                return `<div style="
                    grid-area: ${gridArea};
                    width: 5px;
                    height: 5px;
                    background: ${dotColor};
                    border-radius: 50%;
                    margin: auto;
                    box-shadow: 0 1px 2px rgba(0,0,0,0.3);
                "></div>`;
            }).join('')}
        </div>
    `;
}

function loadHistory() {
    Promise.all([
        authFetch('/api/bets').then(res => res.json()),
        authFetch('/api/players').then(res => res.json())
    ])
    .then(([betsData, playersData]) => {
        const container = document.getElementById('historyList');
        container.innerHTML = '';
        
        if (!betsData.success || !betsData.bets || betsData.bets.length === 0) {
            container.innerHTML = '<p style="color: #fff; text-align: center; padding: 20px;">Chưa có lịch sử cược nào</p>';
            return;
        }
        
        const allBets = betsData.bets.filter(b => b.result).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        const allPlayers = playersData.success ? playersData.players : [];
        
        // Tính thống kê tổng hợp
        let totalBets = allBets.length;
        let totalWins = allBets.filter(b => b.won && !b.isRefund).length;
        let totalLosses = allBets.filter(b => !b.won && !b.isRefund).length;
        let totalRefunds = allBets.filter(b => b.isRefund === true).length;
        let totalBetAmount = allBets.reduce((sum, b) => sum + b.amount, 0);
        let totalWinAmount = 0;
        let totalLoseAmount = 0;
        
        allBets.forEach(bet => {
            if (bet.isRefund === true) {
                // HOÀN TIỀN: không tính vào thắng/thua
            } else if (bet.won && bet.profit) {
                totalWinAmount += Math.floor(bet.profit);
            } else if (!bet.won) {
                totalLoseAmount += bet.amount;
            }
        });
        
        const netProfit = totalWinAmount - totalLoseAmount;
        
        // Bảng thống kê tổng hợp
        const statsDiv = document.createElement('div');
        statsDiv.style.cssText = 'background: rgba(255,255,255,0.1); padding: 15px; border-radius: 10px; margin-bottom: 15px; color: #fff;';
        statsDiv.innerHTML = `
            <h3 style="margin-bottom: 15px; color: #fff; font-size: 18px; font-weight: bold; text-align: center; text-shadow: 2px 2px 4px rgba(0,0,0,0.8);">📊 THỐNG KÊ TỔNG HỢP TẤT CẢ NGƯỜI CHƠI</h3>
            <table style="width: 100%; border-collapse: collapse; font-size: 14px; color: #fff;">
                <tr style="border-bottom: 2px solid #fff;">
                    <th style="padding: 8px; text-align: left; font-weight: bold;">Chỉ số</th>
                    <th style="padding: 8px; text-align: right; font-weight: bold;">Giá trị</th>
                </tr>
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                    <td style="padding: 8px;">📌 Tổng số ván cược</td>
                    <td style="padding: 8px; text-align: right; font-weight: bold;">${totalBets}</td>
                </tr>
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                    <td style="padding: 8px; color: #4CAF50;">✅ Số ván thắng</td>
                    <td style="padding: 8px; text-align: right; font-weight: bold; color: #4CAF50;">${totalWins}</td>
                </tr>
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                    <td style="padding: 8px; color: #f44336;">❌ Số ván thua</td>
                    <td style="padding: 8px; text-align: right; font-weight: bold; color: #f44336;">${totalLosses}</td>
                </tr>
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                    <td style="padding: 8px; color: #4ecdc4;">💰 Số ván hoàn tiền</td>
                    <td style="padding: 8px; text-align: right; font-weight: bold; color: #4ecdc4;">${totalRefunds}</td>
                </tr>
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                    <td style="padding: 8px;">💰 Tổng tiền đã đặt</td>
                    <td style="padding: 8px; text-align: right; font-weight: bold;">${totalBetAmount.toLocaleString()} VNĐ</td>
                </tr>
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                    <td style="padding: 8px; color: #4CAF50;">💵 Tổng tiền thắng</td>
                    <td style="padding: 8px; text-align: right; font-weight: bold; color: #4CAF50;">+${totalWinAmount.toLocaleString()} VNĐ</td>
                </tr>
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                    <td style="padding: 8px; color: #f44336;">💸 Tổng tiền thua</td>
                    <td style="padding: 8px; text-align: right; font-weight: bold; color: #f44336;">-${totalLoseAmount.toLocaleString()} VNĐ</td>
                </tr>
                <tr style="background: rgba(255,255,255,0.15);">
                    <td style="padding: 8px; font-weight: bold; color: #fff; font-size: 15px;">📈 Lãi/Lỗ ròng</td>
                    <td style="padding: 8px; text-align: right; font-weight: bold; font-size: 16px; color: ${netProfit >= 0 ? '#4CAF50' : '#f44336'};">${netProfit >= 0 ? '+' : ''}${netProfit.toLocaleString()} VNĐ</td>
                </tr>
            </table>
        `;
        container.appendChild(statsDiv);
        
        // Scroll lên đầu để thấy ván mới nhất
        container.scrollTop = 0;
        if (container.parentElement) {
            container.parentElement.scrollTop = 0;
        }
        
        // Tiêu đề chi tiết
        const historyTitle = document.createElement('h3');
        historyTitle.style.cssText = 'margin: 15px 0 10px 0; color: #fff; font-size: 16px; font-weight: bold; text-align: center; text-shadow: 2px 2px 4px rgba(0,0,0,0.8);';
        historyTitle.textContent = '📋 CHI TIẾT LỊCH SỬ CƯỢC (MỚI NHẤT)';
        container.appendChild(historyTitle);
        
        // Nhóm các cược theo ván (roundId)
        const rounds = [];
        const roundMap = new Map();
        
        allBets.forEach(bet => {
            const roundId = bet.roundId || `legacy_${bet.timestamp.substring(0, 19)}`;
            if (!roundMap.has(roundId)) {
                roundMap.set(roundId, []);
            }
            roundMap.get(roundId).push(bet);
        });
        
        // Chuyển thành array
        roundMap.forEach((bets, roundId) => {
            rounds.push({
                roundId: roundId,
                bets: bets,
                timestamp: bets[0].roundTimestamp || bets[0].timestamp,
                result: bets[0].result,
                resultNumber: bets[0].resultNumber,
                dice1: bets[0].dice1,
                dice2: bets[0].dice2,
                dice3: bets[0].dice3
            });
        });
        
        // Sắp xếp theo timestamp - VÁN MỚI NHẤT LÊN ĐẦU TRANG 1
        rounds.sort((a, b) => {
            const aTime = new Date(a.timestamp).getTime();
            const bTime = new Date(b.timestamp).getTime();
            return bTime - aTime; // MỚI NHẤT LÊN ĐẦU: bTime lớn hơn thì b lên trước
        });
        
        // Hiển thị 20 ván gần nhất
        const recentRounds = rounds.slice(0, 20);
        
        recentRounds.forEach((round, roundIndex) => {
            let totalBetInRound = 0;
            let totalWinInRound = 0;
            let totalLoseInRound = 0;
            
            // Nhóm theo người chơi
            const playerBets = new Map();
            
            round.bets.forEach(bet => {
                totalBetInRound += bet.amount;
                
                if (!playerBets.has(bet.userId)) {
                    const player = allPlayers.find(p => p.id === bet.userId);
                    playerBets.set(bet.userId, {
                        username: player ? (player.nickname || player.username) : bet.userId,
                        bets: []
                    });
                }
                playerBets.get(bet.userId).bets.push(bet);
                
                if (bet.won && bet.profit) {
                    totalWinInRound += Math.floor(bet.profit);
                } else if (!bet.won) {
                    totalLoseInRound += bet.amount;
                }
            });
            
            const netProfitRound = totalWinInRound - totalLoseInRound;
            const isWinRound = netProfitRound > 0;
            const resultType = round.resultNumber >= 3 && round.resultNumber <= 10 ? 'Xỉu' : 'Tài';
            
            // Tạo danh sách người chơi và cược
            let playerDetailsHTML = '';
            playerBets.forEach((data, userId) => {
                const betTypes = {};
                data.bets.forEach(bet => {
                    if (!betTypes[bet.type]) {
                        betTypes[bet.type] = { count: 0, amount: 0, won: 0 };
                    }
                    betTypes[bet.type].count++;
                    betTypes[bet.type].amount += bet.amount;
                    if (bet.won) betTypes[bet.type].won++;
                });
                
                playerDetailsHTML += `
                    <div style="margin-bottom: 8px; padding: 8px; background: rgba(0,0,0,0.2); border-radius: 5px;">
                        <div style="font-weight: bold; color: #4CAF50; margin-bottom: 5px;">👤 ${data.username}</div>
                        ${Object.keys(betTypes).map(type => {
                            const stat = betTypes[type];
                            const wonText = stat.won > 0 ? ` (${stat.won}/${stat.count} thắng)` : '';
                            return `<div style="padding-left: 10px; font-size: 13px;">• ${type}: ${stat.amount.toLocaleString()} VNĐ${wonText}</div>`;
                        }).join('')}
                    </div>
                `;
            });
            
            const displayRoundId = typeof round.roundId === 'number' ? round.roundId : (rounds.length - roundIndex);
            
            const div = document.createElement('div');
            div.style.cssText = `
                margin-bottom: 15px;
                padding: 12px;
                background: ${isWinRound ? 'rgba(76, 175, 80, 0.15)' : 'rgba(244, 67, 54, 0.15)'};
                border-radius: 8px;
                border: 2px solid ${isWinRound ? '#4CAF50' : '#f44336'};
                box-shadow: 0 0 10px rgba(0, 0, 0, 0.3);
            `;
            
            div.innerHTML = `
                <div style="color: #fff; font-size: 14px;">
                    <div style="margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid rgba(255,255,255,0.2);">
                        <strong style="color: #fff; font-size: 17px; font-weight: bold; text-shadow: 2px 2px 4px rgba(0,0,0,0.8);">🎲 VÁN #${displayRoundId} - ${isWinRound ? '🎉 NGƯỜI CHƠI THẮNG' : '❌ NHÀ CÁI THẮNG'}</strong>
                        <span style="float: right; color: #ccc; font-size: 12px;">🕐 ${new Date(round.timestamp).toLocaleString('vi-VN')}</span>
                    </div>
                    
                    <div style="background: rgba(0,0,0,0.3); padding: 8px; border-radius: 6px; margin-bottom: 8px;">
                        <table style="width: 100%; border-collapse: collapse; color: #fff; font-size: 13px;">
                            <tr>
                                <td style="padding: 6px 0; font-weight: bold;">🎲 Kết quả ván:</td>
                                <td style="padding: 6px 0; text-align: right; font-weight: bold; font-size: 15px; color: #fff;">${resultType} (${round.resultNumber} điểm)</td>
                            </tr>
                            ${round.dice1 && round.dice2 && round.dice3 ? `
                            <tr>
                                <td colspan="2" style="padding: 6px 0; text-align: center;">
                                    <div style="display: flex; gap: 4px; justify-content: center; align-items: center; margin-top: 4px;">
                                        ${createSmallDiceHTML(round.dice1)}
                                        ${createSmallDiceHTML(round.dice2)}
                                        ${createSmallDiceHTML(round.dice3)}
                                    </div>
                                </td>
                            </tr>
                            ` : ''}
                        </table>
                    </div>
                    
                    <div style="background: rgba(0,0,0,0.3); padding: 8px; border-radius: 6px; margin-bottom: 8px;">
                        <div style="color: #fff; font-weight: bold; margin-bottom: 6px; font-size: 14px; text-shadow: 1px 1px 2px rgba(0,0,0,0.8);">📊 CHI TIẾT CƯỢC:</div>
                        ${playerDetailsHTML}
                    </div>
                    
                    <div style="background: rgba(255,255,255,0.1); padding: 10px; border-radius: 6px; border: 2px solid rgba(255,255,255,0.3);">
                        <table style="width: 100%; border-collapse: collapse; color: #fff; font-size: 13px;">
                            <tr>
                                <td style="padding: 4px 0;">💰 Tổng cược:</td>
                                <td style="padding: 4px 0; text-align: right; font-weight: bold;">${totalBetInRound.toLocaleString()} VNĐ</td>
                            </tr>
                            ${totalWinInRound > 0 ? `
                            <tr>
                                <td style="padding: 4px 0; color: #4CAF50;">💵 Tổng thắng:</td>
                                <td style="padding: 4px 0; text-align: right; font-weight: bold; color: #4CAF50;">+${totalWinInRound.toLocaleString()} VNĐ</td>
                            </tr>
                            ` : ''}
                            ${totalLoseInRound > 0 ? `
                            <tr>
                                <td style="padding: 4px 0; color: #f44336;">💸 Tổng thua:</td>
                                <td style="padding: 4px 0; text-align: right; font-weight: bold; color: #f44336;">-${totalLoseInRound.toLocaleString()} VNĐ</td>
                            </tr>
                            ` : ''}
                            <tr style="background: rgba(255,255,255,0.15); border-top: 2px solid rgba(255,255,255,0.3);">
                                <td style="padding: 8px 0; font-weight: bold; color: #fff; font-size: 14px;">📈 Lãi/Lỗ ván này:</td>
                                <td style="padding: 8px 0; text-align: right; font-weight: bold; font-size: 16px; color: ${netProfitRound >= 0 ? '#4CAF50' : '#f44336'};">
                                    ${netProfitRound >= 0 ? '+' : ''}${netProfitRound.toLocaleString()} VNĐ
                                </td>
                            </tr>
                        </table>
                    </div>
                </div>
            `;
            
            container.appendChild(div);
        });
        
        // Thêm nút xem thêm nếu có nhiều hơn 20 ván
        if (rounds.length > 20) {
            const moreBtn = document.createElement('div');
            moreBtn.style.cssText = 'text-align: center; margin-top: 15px; color: #fff; font-size: 14px; font-weight: bold;';
            moreBtn.innerHTML = `<p>Hiển thị 20 ván gần nhất. Tổng có ${rounds.length} ván.</p>`;
            container.appendChild(moreBtn);
        }
    })
    .catch(error => {
        console.error('Lỗi khi load lịch sử:', error);
        const container = document.getElementById('historyList');
        if (container) {
            container.innerHTML = '<p style="color: #f44336; text-align: center; padding: 20px;">❌ Lỗi khi tải lịch sử: ' + (error.message || 'Không xác định') + '</p>';
        }
    });
}

function loadTransactions() {
    authFetch('/api/transactions')
        .then(res => res.json())
        .then(data => {
            const container = document.getElementById('transactionsList');
            container.innerHTML = '';
            
            if (data.transactions.length === 0) {
                container.innerHTML = '<p style="color: #888;">Chưa có giao dịch</p>';
                return;
            }
            
            data.transactions.reverse().forEach(tx => {
                const div = document.createElement('div');
                div.className = 'history-item';
                div.innerHTML = `
                    <div><strong>${tx.userId}</strong> - ${tx.type === 'deposit' ? '💰 Nạp' : '💸 Rút'}: ${tx.amount.toLocaleString()} VNĐ</div>
                    <div style="color: #888; font-size: 12px;">${new Date(tx.timestamp).toLocaleString()}</div>
                `;
                container.appendChild(div);
            });
        });
}

let playerBalances = {};

function loadStats() {
    authFetch('/api/stats')
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                document.getElementById('onlineCount').textContent = data.onlineCount;
                
                // Hiển thị tổng số tiền của người online
                const totalBalance = data.totalOnlineBalance || 0;
                document.getElementById('totalOnlineBalance').textContent = totalBalance.toLocaleString();
                
                document.getElementById('taiAmount').textContent = data.stats.tai > 0 ? data.stats.tai.toLocaleString() : '0';
                document.getElementById('xiuAmount').textContent = data.stats.xiu > 0 ? data.stats.xiu.toLocaleString() : '0';
                document.getElementById('chanAmount').textContent = data.stats.chan > 0 ? data.stats.chan.toLocaleString() : '0';
                document.getElementById('leAmount').textContent = data.stats.le > 0 ? data.stats.le.toLocaleString() : '0';
                document.getElementById('totalAmount').textContent = data.stats.total > 0 ? data.stats.total.toLocaleString() : '0';
                
                // Cập nhật số tiền cược trên các nút số
                for (let num = 3; num <= 18; num++) {
                    const amountDiv = document.getElementById(`numAmount${num}`);
                    if (amountDiv) {
                        const amount = data.stats.numbers[num] || 0;
                        if (amount > 0) {
                            amountDiv.textContent = amount.toLocaleString();
                            amountDiv.style.display = 'block';
                        } else {
                            amountDiv.style.display = 'none';
                        }
                    }
                }
                
                // Cập nhật số tiền cược trên các mặt xúc xắc
                for (let i = 1; i <= 6; i++) {
                    const diceAmountDiv = document.getElementById(`diceAmount${i}`);
                    if (diceAmountDiv && data.stats.dice) {
                        const amount = data.stats.dice[i] || 0;
                        if (amount > 0) {
                            diceAmountDiv.textContent = amount.toLocaleString();
                            diceAmountDiv.style.display = 'block';
                        } else {
                            diceAmountDiv.style.display = 'none';
                        }
                    }
                }
                
                loadOnlineUsersWithBalance();
            }
        });
}

function loadOnlineUsersWithBalance() {
    authFetch('/api/stats')
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                const usersList = document.getElementById('onlineUsersList');
                const players = data.onlineUsers.filter(u => u.role === 'player');
                
                if (players.length > 0) {
                    authFetch('/api/players')
                        .then(res => res.json())
                        .then(playersData => {
                            const playersMap = {};
                            if (playersData.success) {
                                playersData.players.forEach(p => {
                                    playersMap[p.id] = p.balance;
                                    playerBalances[p.id] = p.balance;
                                });
                            }
                            
                            usersList.innerHTML = players.map(u => {
                                const balance = playerBalances[u.userId] || playersMap[u.userId] || 0;
                                return `<div class="online-user" id="player-${u.userId}">
                                    👤 ${u.username} 
                                    <span style="color: #4CAF50; font-weight: bold;">💰 ${balance.toLocaleString()}</span>
                                </div>`;
                            }).join('');
                        });
                } else {
                    usersList.innerHTML = '';
                }
            }
        });
}

function openBetting(fromTimeline = false, durationSeconds = null) {
    hapticFeedback(20);
    console.log('🔘 MỞ CỬA được bấm!');
    
    // 🛡️ LƯU THỜI ĐIỂM MỞ CỬA để tránh đóng cửa ngay
    lastOpenBettingTime = Date.now();
    console.log(`🛡️ Đánh dấu thời điểm mở cửa: ${new Date(lastOpenBettingTime).toLocaleTimeString()}`);
    
    stopVideoFreeze();
    
    const btn = document.getElementById('openBettingBtn');
    if (btn) {
        btn.classList.add('button-activated');
        setTimeout(() => btn.classList.remove('button-activated'), 2000);
    }
    
    // Reset trạng thái Admin khi mở cửa mới
    resetAdminSelection();
    
    // CHỈ gửi expectedCloseDurationSeconds nếu có từ timeline
    const requestBody = {};
    if (durationSeconds && durationSeconds > 0) {
        requestBody.expectedCloseDurationSeconds = durationSeconds;
        console.log(`⏰ Gửi expectedCloseDurationSeconds = ${durationSeconds} giây (từ timeline)`);
    } else {
        console.log(`⏰ Không gửi expectedCloseDurationSeconds - chờ sự kiện 'close' từ timeline`);
    }
    
    // Gửi request mở cửa
    authFetch('/api/open-betting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
    })
    .then(res => res.json())
    .then(data => {
        console.log('✅ Phản hồi mở cửa:', data);
                if (data.success) {
                    updateBettingStatus(true);
                    
                    // Nếu gọi từ timeline/auto mode, KHÔNG tự động đóng cửa
                    // Chỉ đóng cửa khi có sự kiện "close" trong timeline
                    if (fromTimeline) {
                        console.log('🎬 Mở cửa từ timeline - Chờ sự kiện "close" để đóng cửa');
                        if (durationSeconds && durationSeconds > 0) {
                            console.log(`🔒 Người chơi sẽ tự động khóa nút sau ${durationSeconds - 1}s (trước ngưng cửa 1s)`);
                        } else {
                            console.log(`🔒 Người chơi khóa nút dựa trên sự kiện 'close' từ timeline`);
                        }
                        return;
                    }
                    
                    // KIỂM TRA TỰ ĐỘNG NGƯNG CỬA (Luôn ưu tiên cấu hình của Admin)
                    const autoCloseCheckbox = document.getElementById('autoCloseAfterAnnounce');
                    const autoCloseEnabled = autoCloseCheckbox && autoCloseCheckbox.checked;
                    
                    if (autoCloseEnabled) {
                        const delayInput = document.getElementById('autoCloseDelaySeconds');
                        const delaySeconds = delayInput ? parseInt(delayInput.value) : 5;
                        
                        console.log(`⏰ Bắt đầu đếm ngược ${delaySeconds} giây để ngừng cửa tự động`);
                        startAutoCloseCountdown(delaySeconds);
                    }
                } else {
            alert('❌ Lỗi khi mở cửa: ' + (data.message || 'Không xác định'));
        }
    })
    .catch(err => {
        console.error('❌ Lỗi mở cửa:', err);
        alert('❌ Lỗi kết nối khi mở cửa: ' + err.message);
    });
}

function closeBetting() {
    hapticFeedback(20);
    console.log('🔘 NGƯNG CỬA được bấm!');
    
    stopAutoCloseCountdown();
    
    const btn = document.getElementById('closeBettingBtn');
    if (btn) {
        btn.classList.add('button-activated');
        setTimeout(() => btn.classList.remove('button-activated'), 2000);
    }
    
    authFetch('/api/close-betting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    })
    .then(res => res.json())
    .then(data => {
        console.log('✅ Phản hồi ngưng cửa:', data);
        if (data.success) {
            updateBettingStatus(false);
            
            // Cập nhật betSummary từ response
            if (data.betSummary) {
                currentBetSummary = data.betSummary;
                updateBetSummaryDisplay(data.betSummary);
            }
            
            // Tự động chọn bên ngược lại sau khi ngưng cửa
            setTimeout(() => {
                autoSelectOppositeResult();
            }, 100);
        } else {
            alert('❌ Lỗi khi ngưng cửa: ' + (data.message || 'Không xác định'));
        }
    })
    .catch(err => {
        console.error('❌ Lỗi ngưng cửa:', err);
        alert('❌ Lỗi kết nối khi ngưng cửa: ' + err.message);
    });
}

function loadBettingStatus() {
    authFetch('/api/betting-status')
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                updateBettingStatus(data.isBettingOpen);
            }
        });
}

function updateBettingStatus(isOpen) {
    isBettingOpen = isOpen;
    const openBtn = document.getElementById('openBettingBtn');
    const closeBtn = document.getElementById('closeBettingBtn');
    
    if (isOpen) {
        openBtn.disabled = false;
        openBtn.style.opacity = '1';
        openBtn.classList.add('betting-active');
        closeBtn.disabled = false;
        closeBtn.style.opacity = '1';
        closeBtn.classList.remove('stop-active');
    } else {
        openBtn.disabled = false;
        openBtn.style.opacity = '1';
        openBtn.classList.remove('betting-active');
        closeBtn.disabled = false;
        closeBtn.style.opacity = '1';
        closeBtn.classList.add('stop-active');
    }
}

function startAutoCloseCountdown(seconds) {
    stopAutoCloseCountdown();
    
    autoCloseCountdown = seconds;
    updateBettingStatus(true);
    
    autoCloseTimer = setInterval(() => {
        autoCloseCountdown--;
        
        if (autoCloseCountdown > 0) {
            updateBettingStatus(true);
            console.log(`⏰ Tự động ngừng cửa sau ${autoCloseCountdown} giây`);
        } else {
            stopAutoCloseCountdown();
            closeBetting();
            console.log('🔒 HẾT THỜI GIAN - Tự động ngừng cửa');
        }
    }, 1000);
}

function stopAutoCloseCountdown() {
    if (autoCloseTimer) {
        clearInterval(autoCloseTimer);
        autoCloseTimer = null;
    }
    autoCloseCountdown = 0;
}

socket.on('bettingPhase', (data) => {
    updateBettingStatus(data.isBetting);
});

socket.on('forceLogout', (data) => {
    console.log('🚫 Force logout:', data.message);
    alert('⚠️ ' + data.message);
    setTimeout(() => {
        localStorage.removeItem('adminSessionId');
        localStorage.removeItem('adminUser');
        logout();
    }, 1000);
});

function logout() {
    localStorage.removeItem('adminSessionId');
    localStorage.removeItem('adminUser');
    currentUser = null;
    sessionId = null;
    document.getElementById('adminPanel').style.display = 'none';
    document.getElementById('loginModal').style.display = 'flex';
    location.reload();
}

socket.on('newBet', () => {
    loadPendingBets();
    loadStats();
});

socket.on('newBetAdmin', (betData) => {
    loadPendingBets();
    loadStats();
    
    // Hiển thị thông báo cược mới real-time (chỉ admin nhận được)
    if (betData && betData.playerName) {
        const betType = betData.type;
        const betAmount = betData.amount.toLocaleString();
        const playerName = betData.playerName;
        const playerId = betData.playerId || '';
        
        // Tạo notification popup
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 70px;
            right: 20px;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 15px 20px;
            border-radius: 12px;
            font-size: 14px;
            font-weight: bold;
            z-index: 10000;
            box-shadow: 0 8px 32px rgba(0,0,0,0.4);
            animation: slideInRight 0.3s ease-out;
            min-width: 250px;
            border: 2px solid rgba(255,255,255,0.3);
        `;
        
        let betTypeDisplay = betType;
        let betColor = '#fff';
        if (betType === 'Tài') {
            betColor = '#ff4444';
            betTypeDisplay = '🔴 TÀI';
        } else if (betType === 'Xỉu') {
            betColor = '#4444ff';
            betTypeDisplay = '🔵 XỈU';
        } else if (betType === 'Chẵn') {
            betTypeDisplay = '⚪ CHẴN';
        } else if (betType === 'Lẻ') {
            betTypeDisplay = '⚫ LẺ';
        } else if (betType.startsWith('dice')) {
            const diceNum = betType.replace('dice', '');
            betTypeDisplay = `🎲 MẶT ${diceNum}`;
        } else if (!isNaN(betType)) {
            betTypeDisplay = `🎯 SỐ ${betType}`;
        }
        
        notification.innerHTML = `
            <div style="display: flex; align-items: center; gap: 10px;">
                <div style="font-size: 24px;">💰</div>
                <div style="flex: 1;">
                    <div style="font-size: 16px; margin-bottom: 5px;">
                        ${playerName}${playerId ? ` (${playerId})` : ''}
                    </div>
                    <div style="font-size: 18px; color: ${betColor};">
                        ${betTypeDisplay}: ${betAmount}đ
                    </div>
                </div>
            </div>
        `;
        
        document.body.appendChild(notification);
        
        // Auto remove sau 4 giây
        setTimeout(() => {
            notification.style.animation = 'slideOutRight 0.3s ease-in';
            setTimeout(() => notification.remove(), 300);
        }, 4000);
        
        hapticFeedback(20);
        console.log(`💰 CƯỢC MỚI: ${playerName} đặt ${betTypeDisplay} - ${betAmount}đ`);
    }
});

socket.on('betApproved', () => {
    loadPendingBets();
    loadStats();
});

socket.on('betCancelled', () => {
    loadPendingBets();
    loadStats();
});

socket.on('allBetsApproved', (data) => {
    loadPendingBets();
    loadStats();
});

// 📡 ADMIN NHẬN YÊU CẦU GỬI THỜI GIAN VIDEO HIỆN TẠI
socket.on('sendCurrentVideoTime', (data) => {
    const videoEl = document.getElementById('adminVideo');
    if (videoEl && !videoEl.paused && videoEl.duration) {
        const currentTime = videoEl.currentTime;
        console.log(`📡 Gửi thời gian video hiện tại: ${currentTime.toFixed(2)}s`);
        socket.emit('videoTimeSync', { currentTime: currentTime });
    } else {
        console.log('⚠️ Video không đang phát, không gửi thời gian');
    }
});

socket.on('playerRequestVideo', (data) => {
    const { videoIndex, buttonName, playerName } = data;
    const videoSourceDisplay = document.getElementById('videoSourceDisplay');
    const currentVideoSourceIndicator = document.getElementById('currentVideoSourceIndicator');
    const currentVideoSourceText = document.getElementById('currentVideoSourceText');
    
    console.log(`🎬 ${playerName || 'Người chơi'} bấm nút ${buttonName} → Yêu cầu phát Video ${videoIndex + 1}`);
    
    if (videoSourceDisplay) {
        videoSourceDisplay.style.display = 'block';
    }
    
    if (currentVideoSourceIndicator && currentVideoSourceText) {
        currentVideoSourceIndicator.style.display = 'block';
        currentVideoSourceText.textContent = `${playerName || 'Người chơi'} yêu cầu phát Video ${videoIndex + 1} (${buttonName})`;
    }
    
    if (videoFiles.length > videoIndex && videoFiles[videoIndex]) {
        console.log(`▶️ Tự động phát video: ${videoFiles[videoIndex].name}`);
        
        if (cameraStream) {
            stopCamera();
        }
        
        selectVideo(videoIndex);
        playSelectedVideo(videoIndex);
        
        const video1NameEl = document.getElementById('video1Name');
        const video2NameEl = document.getElementById('video2Name');
        
        if (videoIndex === 0 && video1NameEl) {
            video1NameEl.style.color = '#4CAF50';
            video1NameEl.style.fontWeight = 'bold';
            if (video2NameEl) video2NameEl.style.color = '#fff';
        } else if (videoIndex === 1 && video2NameEl) {
            video2NameEl.style.color = '#4CAF50';
            video2NameEl.style.fontWeight = 'bold';
            if (video1NameEl) video1NameEl.style.color = '#fff';
        }
        
        hapticFeedback(30);
    } else {
        console.log(`⚠️ Không tìm thấy video index ${videoIndex}`);
        alert(`⚠️ Chưa có Video ${videoIndex + 1} trong thư viện. Vui lòng tải video lên!`);
    }
});

socket.on('allBetsCancelled', (data) => {
    loadPendingBets();
    loadStats();
});

socket.on('gameResult', () => {
    loadPendingBets();
    loadHistory();
    loadStats();
});

socket.on('onlineUsersUpdate', (data) => {
    loadStats();
});

socket.on('balanceUpdate', (data) => {
    playerBalances[data.userId] = data.balance;
    
    const playerElement = document.getElementById(`player-${data.userId}`);
    if (playerElement) {
        const parts = playerElement.innerHTML.split('💰');
        if (parts.length > 1) {
            playerElement.innerHTML = parts[0] + `💰 <span style="color: #4CAF50; font-weight: bold;">${data.balance.toLocaleString()}</span>`;
        }
    }
    
    loadPlayers();
});

function openFullscreen(type) {
    const fullscreenId = type + 'Fullscreen';
    const fullscreenElement = document.getElementById(fullscreenId);
    
    if (!fullscreenElement) return;
    
    fullscreenElement.classList.add('active');
    
    if (type === 'players') {
        loadPlayersFullscreen();
    } else if (type === 'history') {
        loadHistoryFullscreen();
    } else if (type === 'transactions') {
        loadTransactionsFullscreen();
        loadPlayersToDropdowns();
    }
}

function closeFullscreen(type) {
    const fullscreenId = type + 'Fullscreen';
    const fullscreenElement = document.getElementById(fullscreenId);
    
    if (!fullscreenElement) return;
    
    fullscreenElement.classList.add('closing');
    
    setTimeout(() => {
        fullscreenElement.classList.remove('active', 'closing');
    }, 300);
}

function loadPlayersFullscreen() {
    authFetch('/api/players')
        .then(res => res.json())
        .then(data => {
            const container = document.getElementById('playersFullscreenContent');
            
            if (!data.success || data.players.length === 0) {
                container.innerHTML = '<p style="color: #888; text-align: center; padding: 20px;">Chưa có người chơi nào</p>';
                return;
            }
            
            container.innerHTML = data.players.map(player => {
                const currentDomain = window.location.origin;
                const playerLink = player.playerId ? `${currentDomain}/player/${player.playerId}` : 'N/A';
                
                return `
                <div class="player-card" style="margin-bottom: 15px;">
                    <div class="player-info-row">
                        <strong style="font-size: 18px;">👤 ${player.nickname || player.username}</strong>
                        <span class="player-balance" style="font-size: 18px;">💰 ${player.balance.toLocaleString()}</span>
                    </div>
                    <div style="margin-top: 10px; padding: 10px; background: rgba(255,255,255,0.1); border-radius: 8px;">
                        <div style="margin-bottom: 5px;"><strong>🆔 ID:</strong> ${player.playerId || player.id}</div>
                        <div style="margin-bottom: 5px;"><strong>👤 Username:</strong> ${player.username}</div>
                        <div style="margin-bottom: 5px;"><strong>🔑 Mật khẩu:</strong> ${player.password}</div>
                        ${player.playerId ? `
                        <div style="margin-top: 10px;">
                            <strong>🔗 Link riêng:</strong>
                            <div style="display: flex; gap: 5px; margin-top: 5px;">
                                <input type="text" value="${playerLink}" readonly style="flex: 1; padding: 8px; border-radius: 5px; border: 1px solid #ddd; font-size: 12px;">
                                <button onclick="copyToClipboard('${playerLink}')" style="padding: 8px 15px; background: #4CAF50; color: white; border: none; border-radius: 5px; cursor: pointer;">📋 Copy</button>
                            </div>
                        </div>
                        ` : ''}
                    </div>
                    <div style="display: flex; gap: 10px; margin-top: 10px;">
                        <button onclick="editPlayer('${player.id}', '${player.username}', '${player.password}', ${player.balance})" style="flex: 1; padding: 10px; background: #2196F3; color: white; border: none; border-radius: 8px; cursor: pointer; font-size: 14px;">✏️ Chỉnh Sửa</button>
                        <button onclick="viewPlayerHistory('${player.id}', '${player.nickname || player.username}')" style="flex: 1; padding: 10px; background: #FF9800; color: white; border: none; border-radius: 8px; cursor: pointer; font-size: 14px;">📜 Lịch Sử</button>
                    </div>
                    <div style="margin-top: 8px; padding: 8px; background: rgba(0,0,0,0.2); border-radius: 5px; font-size: 12px;">
                        <div>📊 Tổng cược: <strong>${player.totalBets || 0}</strong></div>
                        <div style="color: #4CAF50;">✅ Thắng: <strong>${player.wins || 0}</strong></div>
                        <div style="color: #f44336;">❌ Thua: <strong>${player.losses || 0}</strong></div>
                    </div>
                </div>
                `;
            }).join('');
        });
}

function loadHistoryFullscreen(playerId, playerName) {
    authFetch('/api/bets')
        .then(res => res.json())
        .then(data => {
            const container = document.getElementById('historyFullscreenContent');
            const headerTitle = document.querySelector('#historyFullscreen .fullscreen-header h2');
            
            if (headerTitle) {
                headerTitle.textContent = `📜 Lịch Sử - ${playerName}`;
            }
            
            container.innerHTML = '';
            
            const playerBets = data.bets.filter(b => b.userId === playerId && b.result);
            
            if (playerBets.length === 0) {
                container.innerHTML = '<p style="color: #fff; text-align: center; padding: 20px; font-size: 18px;">Người chơi chưa có lịch sử cược nào</p>';
                return;
            }
            
            let totalBets = playerBets.length;
            let totalWins = playerBets.filter(b => b.won && !b.isRefund).length;
            let totalLosses = playerBets.filter(b => !b.won && !b.isRefund).length;
            let totalRefunds = playerBets.filter(b => b.isRefund === true).length;
            let totalBetAmount = playerBets.reduce((sum, b) => sum + b.amount, 0);
            let totalWinAmount = 0;
            let totalLoseAmount = 0;
            
            playerBets.forEach(bet => {
                if (bet.isRefund === true) {
                    // HOÀN TIỀN: không tính vào thắng/thua
                } else if (bet.won) {
                    const numberOdds = {
                        4: 30, 5: 18, 6: 14, 7: 12, 8: 8, 9: 6, 10: 6,
                        11: 6, 12: 6, 13: 8, 14: 12, 15: 14, 16: 18, 17: 30
                    };
                    let winAmount;
                    if (!isNaN(bet.type)) {
                        const betNumber = parseInt(bet.type);
                        const multiplier = numberOdds[betNumber] || 1;
                        winAmount = Math.floor(bet.amount * multiplier * 0.97);
                    } else {
                        winAmount = Math.floor(bet.amount * 0.97);
                    }
                    totalWinAmount += winAmount;
                } else {
                    totalLoseAmount += bet.amount;
                }
            });
            
            const netProfit = totalWinAmount - totalLoseAmount;
            
            const statsDiv = document.createElement('div');
            statsDiv.style.cssText = 'background: rgba(255,255,255,0.1); padding: 20px; border-radius: 10px; margin-bottom: 20px; color: #fff;';
            statsDiv.innerHTML = `
                <h3 style="margin-bottom: 15px; color: #ffd700; font-size: 20px; text-align: center;">📊 BẢNG THỐNG KÊ TỔNG HỢP</h3>
                <table style="width: 100%; border-collapse: collapse; font-size: 16px; color: #fff;">
                    <tr style="border-bottom: 2px solid #ffd700;">
                        <th style="padding: 10px; text-align: left;">Chỉ số</th>
                        <th style="padding: 10px; text-align: right;">Giá trị</th>
                    </tr>
                    <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                        <td style="padding: 10px;">📌 Tổng số ván cược</td>
                        <td style="padding: 10px; text-align: right; font-weight: bold;">${totalBets}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                        <td style="padding: 10px; color: #4CAF50;">✅ Số ván thắng</td>
                        <td style="padding: 10px; text-align: right; font-weight: bold; color: #4CAF50;">${totalWins}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                        <td style="padding: 10px; color: #f44336;">❌ Số ván thua</td>
                        <td style="padding: 10px; text-align: right; font-weight: bold; color: #f44336;">${totalLosses}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                        <td style="padding: 10px; color: #4ecdc4;">💰 Số ván hoàn tiền</td>
                        <td style="padding: 10px; text-align: right; font-weight: bold; color: #4ecdc4;">${totalRefunds}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                        <td style="padding: 10px;">💰 Tổng tiền đã đặt</td>
                        <td style="padding: 10px; text-align: right; font-weight: bold;">${totalBetAmount.toLocaleString()} VNĐ</td>
                    </tr>
                    <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                        <td style="padding: 10px; color: #4CAF50;">💵 Tổng tiền thắng</td>
                        <td style="padding: 10px; text-align: right; font-weight: bold; color: #4CAF50;">+${totalWinAmount.toLocaleString()} VNĐ</td>
                    </tr>
                    <tr style="border-bottom: 1px solid rgba(255,255,255,0.2);">
                        <td style="padding: 10px; color: #f44336;">💸 Tổng tiền thua</td>
                        <td style="padding: 10px; text-align: right; font-weight: bold; color: #f44336;">-${totalLoseAmount.toLocaleString()} VNĐ</td>
                    </tr>
                    <tr style="background: rgba(255,215,0,0.2);">
                        <td style="padding: 10px; font-weight: bold; color: #ffd700;">📈 Lãi/Lỗ ròng</td>
                        <td style="padding: 10px; text-align: right; font-weight: bold; font-size: 18px; color: ${netProfit >= 0 ? '#4CAF50' : '#f44336'};">${netProfit >= 0 ? '+' : ''}${netProfit.toLocaleString()} VNĐ</td>
                    </tr>
                </table>
            `;
            container.appendChild(statsDiv);
            
            // Scroll lên đầu để thấy ván mới nhất
            container.scrollTop = 0;
            if (container.parentElement) {
                container.parentElement.scrollTop = 0;
            }
            
            const historyTitle = document.createElement('h3');
            historyTitle.style.cssText = 'margin: 20px 0 15px 0; color: #ffd700; font-size: 20px; text-align: center;';
            historyTitle.textContent = '📋 CHI TIẾT TỪNG VÁN CƯỢC';
            container.appendChild(historyTitle);
            
            // Nhóm các cược theo ván (theo roundId)
            const rounds = [];
            const roundMap = new Map();
            
            playerBets.forEach(bet => {
                const roundId = bet.roundId || `legacy_${bet.timestamp.substring(0, 19)}`;
                if (!roundMap.has(roundId)) {
                    roundMap.set(roundId, []);
                }
                roundMap.get(roundId).push(bet);
            });
            
            // Hàm tạo xí ngầu nhỏ
            function createSmallDiceHTML(number) {
                if (!number) return '';
                
                const dotPositions = {
                    1: ['center'],
                    2: ['top-left', 'bottom-right'],
                    3: ['top-left', 'center', 'bottom-right'],
                    4: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
                    5: ['top-left', 'top-right', 'center', 'bottom-left', 'bottom-right'],
                    6: ['top-left', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-right']
                };
                
                const positions = dotPositions[number] || [];
                const dotColor = (number === 1 || number === 4) ? '#dc2626' : '#000';
                
                return `
                    <div style="
                        width: 30px;
                        height: 30px;
                        background: linear-gradient(145deg, #b0e0e6, #87ceeb);
                        border: 1.5px solid #000;
                        border-radius: 5px;
                        box-shadow: 
                            0 3px 0 #000,
                            0 4px 8px rgba(0,0,0,0.5),
                            inset 0 1px 3px rgba(255,255,255,0.5),
                            inset 0 -1px 3px rgba(0,0,0,0.2);
                        display: inline-grid;
                        grid-template: repeat(3, 1fr) / repeat(3, 1fr);
                        padding: 4px;
                        gap: 2px;
                        transform: translateY(-1px);
                        vertical-align: middle;
                    ">
                        ${positions.map(pos => {
                            let gridArea = '';
                            if (pos === 'top-left') gridArea = '1 / 1';
                            else if (pos === 'top-right') gridArea = '1 / 3';
                            else if (pos === 'center') gridArea = '2 / 2';
                            else if (pos === 'middle-left') gridArea = '2 / 1';
                            else if (pos === 'middle-right') gridArea = '2 / 3';
                            else if (pos === 'bottom-left') gridArea = '3 / 1';
                            else if (pos === 'bottom-right') gridArea = '3 / 3';
                            
                            return `<div style="
                                grid-area: ${gridArea};
                                width: 5px;
                                height: 5px;
                                background: ${dotColor};
                                border-radius: 50%;
                                margin: auto;
                                box-shadow: 0 1px 2px rgba(0,0,0,0.3);
                            "></div>`;
                        }).join('')}
                    </div>
                `;
            }
            
            // Chuyển map thành array và sắp xếp theo roundId mới nhất
            roundMap.forEach((bets, roundId) => {
                rounds.push({
                    roundId: roundId,
                    bets: bets,
                    timestamp: bets[0].roundTimestamp || bets[0].timestamp,
                    result: bets[0].result,
                    resultNumber: bets[0].resultNumber,
                    dice1: bets[0].dice1,
                    dice2: bets[0].dice2,
                    dice3: bets[0].dice3
                });
            });
            
            // Sắp xếp theo timestamp - VÁN MỚI NHẤT LÊN ĐẦU TRANG 1
            rounds.sort((a, b) => {
                const aTime = new Date(a.timestamp).getTime();
                const bTime = new Date(b.timestamp).getTime();
                return bTime - aTime; // MỚI NHẤT LÊN ĐẦU: bTime lớn hơn thì b lên trước
            });
            
            // Bảng tỷ lệ
            const numberOdds = {
                4: 30, 5: 18, 6: 14, 7: 12, 8: 8, 9: 6, 10: 6,
                11: 6, 12: 6, 13: 8, 14: 12, 15: 14, 16: 18, 17: 30
            };
            
            // Hiển thị từng ván
            rounds.forEach((round, roundIndex) => {
                // Thống kê cho ván này
                const betStats = {};
                let totalBetInRound = 0;
                let totalWinInRound = 0;
                let totalLoseInRound = 0;
                
                round.bets.forEach(bet => {
                    totalBetInRound += bet.amount;
                    
                    if (!betStats[bet.type]) {
                        betStats[bet.type] = { count: 0, amount: 0 };
                    }
                    betStats[bet.type].count++;
                    betStats[bet.type].amount += bet.amount;
                    
                    if (bet.isRefund === true) {
                        // HOÀN TIỀN: không tính vào thắng/thua
                    } else if (bet.won) {
                        let winAmount;
                        if (!isNaN(bet.type)) {
                            const betNumber = parseInt(bet.type);
                            const multiplier = numberOdds[betNumber] || 1;
                            winAmount = Math.floor(bet.amount * multiplier * 0.97);
                        } else {
                            winAmount = Math.floor(bet.amount * 0.97);
                        }
                        totalWinInRound += winAmount;
                    } else {
                        totalLoseInRound += bet.amount;
                    }
                });
                
                const netProfitRound = totalWinInRound - totalLoseInRound;
                const isWinRound = netProfitRound > 0;
                const resultType = round.resultNumber >= 3 && round.resultNumber <= 10 ? 'Xỉu' : 'Tài';
                
                // Tạo danh sách chi tiết cược
                let betDetailsHTML = '';
                Object.keys(betStats).forEach(type => {
                    const stat = betStats[type];
                    betDetailsHTML += `
                        <tr>
                            <td style="padding: 5px 10px;">• ${type}:</td>
                            <td style="padding: 5px 10px; text-align: right;">${stat.count} lần</td>
                            <td style="padding: 5px 10px; text-align: right; font-weight: bold;">${stat.amount.toLocaleString()} VNĐ</td>
                        </tr>
                    `;
                });
                
                const displayRoundId = typeof round.roundId === 'number' ? round.roundId : (rounds.length - roundIndex);
                
                const div = document.createElement('div');
                div.style.cssText = `
                    margin-bottom: 20px;
                    padding: 15px;
                    background: ${isWinRound ? 'rgba(76, 175, 80, 0.15)' : 'rgba(244, 67, 54, 0.15)'};
                    border-radius: 10px;
                    border: 2px solid ${isWinRound ? '#4CAF50' : '#f44336'};
                    border-bottom: 3px solid #ff0000;
                    box-shadow: 0 0 10px rgba(255, 0, 0, 0.3);
                `;
                
                div.innerHTML = `
                    <div style="color: #fff; font-size: 16px;">
                        <div style="margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px solid rgba(255,255,255,0.2);">
                            <strong style="color: #ffd700; font-size: 18px;">🎲 VÁN #${displayRoundId} - ${isWinRound ? '🎉 THẮNG' : '❌ THUA'}</strong>
                            <span style="float: right; color: #aaa; font-size: 14px;">🕐 ${new Date(round.timestamp).toLocaleString('vi-VN')}</span>
                        </div>
                        
                        <div style="background: rgba(0,0,0,0.3); padding: 10px; border-radius: 8px; margin-bottom: 10px;">
                            <div style="color: #ffd700; font-weight: bold; margin-bottom: 8px;">📊 THỐNG KÊ CƯỢC VÁN NÀY:</div>
                            <table style="width: 100%; border-collapse: collapse; color: #fff; font-size: 14px;">
                                ${betDetailsHTML}
                                <tr style="border-top: 2px solid rgba(255,255,255,0.3);">
                                    <td colspan="2" style="padding: 8px 10px; font-weight: bold;">Tổng tiền cược:</td>
                                    <td style="padding: 8px 10px; text-align: right; font-weight: bold; color: #ffd700;">${totalBetInRound.toLocaleString()} VNĐ</td>
                                </tr>
                            </table>
                        </div>
                        
                        <div style="background: rgba(0,0,0,0.3); padding: 10px; border-radius: 8px; margin-bottom: 10px;">
                            <table style="width: 100%; border-collapse: collapse; color: #fff; font-size: 15px;">
                                <tr>
                                    <td style="padding: 8px 0;">🎲 Kết quả ván:</td>
                                    <td style="padding: 8px 0; text-align: right; font-weight: bold; color: #ffd700;">${resultType} (${round.resultNumber} điểm)</td>
                                </tr>
                                ${round.dice1 && round.dice2 && round.dice3 ? `
                                <tr>
                                    <td colspan="2" style="padding: 8px 0; text-align: center;">
                                        <div style="display: flex; gap: 5px; justify-content: center; align-items: center; margin-top: 5px;">
                                            ${createSmallDiceHTML(round.dice1)}
                                            ${createSmallDiceHTML(round.dice2)}
                                            ${createSmallDiceHTML(round.dice3)}
                                        </div>
                                    </td>
                                </tr>
                                ` : ''}
                            </table>
                        </div>
                        
                        <div style="background: rgba(255,215,0,0.1); padding: 12px; border-radius: 8px; border: 2px solid #ffd700;">
                            <table style="width: 100%; border-collapse: collapse; color: #fff; font-size: 15px;">
                                ${totalWinInRound > 0 ? `
                                <tr>
                                    <td style="padding: 5px 0; color: #4CAF50;">💵 Tổng thắng:</td>
                                    <td style="padding: 5px 0; text-align: right; font-weight: bold; color: #4CAF50;">+${totalWinInRound.toLocaleString()} VNĐ</td>
                                </tr>
                                ` : ''}
                                ${totalLoseInRound > 0 ? `
                                <tr>
                                    <td style="padding: 5px 0; color: #f44336;">💸 Tổng thua:</td>
                                    <td style="padding: 5px 0; text-align: right; font-weight: bold; color: #f44336;">-${totalLoseInRound.toLocaleString()} VNĐ</td>
                                </tr>
                                ` : ''}
                                <tr style="background: rgba(255,215,0,0.2); border-top: 2px solid #ffd700;">
                                    <td style="padding: 10px 0; font-weight: bold; color: #ffd700; font-size: 16px;">📈 Lãi/Lỗ ván này:</td>
                                    <td style="padding: 10px 0; text-align: right; font-weight: bold; font-size: 18px; color: ${netProfitRound >= 0 ? '#4CAF50' : '#f44336'};">
                                        ${netProfitRound >= 0 ? '+' : ''}${netProfitRound.toLocaleString()} VNĐ
                                    </td>
                                </tr>
                            </table>
                        </div>
                    </div>
                `;
                
                container.appendChild(div);
                
                if (roundIndex < rounds.length - 1) {
                    const separator = document.createElement('div');
                    separator.style.cssText = 'height: 3px; background: linear-gradient(90deg, transparent, #ff0000, transparent); margin: 15px 0;';
                    container.appendChild(separator);
                }
            });
        });
}

function loadTransactionsFullscreen() {
    authFetch('/api/transactions')
        .then(res => res.json())
        .then(data => {
            const container = document.getElementById('transactionsListFullscreen');
            container.innerHTML = '';
            
            if (data.transactions.length === 0) {
                container.innerHTML = '<p style="color: #fff; text-align: center; padding: 20px;">Chưa có giao dịch</p>';
                return;
            }
            
            data.transactions.reverse().forEach(tx => {
                const div = document.createElement('div');
                div.className = 'history-item';
                div.style.marginBottom = '15px';
                div.style.padding = '15px';
                div.style.fontSize = '16px';
                div.style.background = tx.type === 'deposit' ? 'rgba(76, 175, 80, 0.2)' : 'rgba(244, 67, 54, 0.2)';
                div.style.color = '#fff';
                div.style.borderRadius = '8px';
                div.style.border = tx.type === 'deposit' ? '1px solid #4CAF50' : '1px solid #f44336';
                
                div.innerHTML = `
                    <div style="margin-bottom: 8px; color: #fff;"><strong>👤 ${tx.userId}</strong></div>
                    <div style="margin-bottom: 8px; color: #fff;">${tx.type === 'deposit' ? '💰 <strong style="color: #4CAF50;">NẠP TIỀN</strong>' : '💸 <strong style="color: #f44336;">RÚT TIỀN</strong>'}: <strong style="color: #fff;">${tx.amount.toLocaleString()}</strong> VNĐ</div>
                    <div style="color: #aaa; font-size: 14px;">${new Date(tx.timestamp).toLocaleString()}</div>
                `;
                container.appendChild(div);
            });
        });
}

function copyToClipboard(text) {
    navigator.clipboard.writeText(text).then(() => {
        alert('✅ Đã copy link!');
    }).catch(err => {
        alert('❌ Lỗi khi copy: ' + err);
    });
}

let scrubberTimeout;
let videoUpdateInterval;

function switchToPreviewMode() {
    const videoEl = document.getElementById('adminVideo');
    const videoPreview = document.getElementById('adminVideoPreview');
    const videoModeDisplay = document.getElementById('videoMode');
    
    if (!isPreviewMode) {
        isPreviewMode = true;
        videoPreview.currentTime = videoEl.currentTime;
        videoPreview.style.display = 'block';
        if (videoModeDisplay) {
            videoModeDisplay.textContent = '🔍 Tua (Preview)';
            videoModeDisplay.style.color = '#ff9800';
        }
        console.log('Switched to PREVIEW mode');
    }
}

function switchToLiveMode() {
    const videoEl = document.getElementById('adminVideo');
    const videoPreview = document.getElementById('adminVideoPreview');
    const videoModeDisplay = document.getElementById('videoMode');
    
    if (isPreviewMode) {
        videoPreview.currentTime = videoEl.currentTime;
        
        setTimeout(() => {
            videoPreview.style.display = 'none';
            isPreviewMode = false;
            if (videoModeDisplay) {
                videoModeDisplay.textContent = '📹 Live';
                videoModeDisplay.style.color = '#ffd700';
            }
            console.log('Returned to LIVE mode at time:', videoEl.currentTime);
        }, 100);
    }
}

function initVideoScrubber() {
    const videoEl = document.getElementById('adminVideo');
    const videoPreview = document.getElementById('adminVideoPreview');
    const cameraEl = document.getElementById('adminCamera');
    const scrubber = document.getElementById('videoScrubber');
    const progressBar = document.getElementById('videoProgressBar');
    const progressContainer = document.getElementById('videoProgressContainer');
    const currentTimeDisplay = document.getElementById('currentTime');
    const durationDisplay = document.getElementById('duration');
    const cameraSection = document.querySelector('.camera-section');
    
    if (!videoEl || !scrubber) return;
    
    function formatTime(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    }
    
    function updateProgress() {
        if (isPreviewMode && videoPreview.duration) {
            const progress = (videoPreview.currentTime / videoPreview.duration) * 100;
            progressBar.style.width = progress + '%';
            currentTimeDisplay.textContent = formatTime(videoPreview.currentTime);
            durationDisplay.textContent = formatTime(videoPreview.duration);
        } else if (videoEl.duration) {
            const progress = (videoEl.currentTime / videoEl.duration) * 100;
            progressBar.style.width = progress + '%';
            currentTimeDisplay.textContent = formatTime(videoEl.currentTime);
            durationDisplay.textContent = formatTime(videoEl.duration);
        }
    }
    
    function showScrubber() {
        scrubber.style.display = 'block';
        scrubber.classList.remove('hidden');
        
        clearTimeout(scrubberTimeout);
        scrubberTimeout = setTimeout(() => {
            scrubber.classList.add('hidden');
        }, 3000);
    }
    
    function hideScrubber() {
        scrubber.classList.add('hidden');
    }
    
    videoEl.addEventListener('loadedmetadata', () => {
        durationDisplay.textContent = formatTime(videoEl.duration);
        
        if (videoUpdateInterval) {
            clearInterval(videoUpdateInterval);
        }
        
        videoUpdateInterval = setInterval(updateProgress, 100);
    });
    
    videoEl.addEventListener('timeupdate', updateProgress);
    
    cameraSection.addEventListener('click', (e) => {
        if (videoEl.style.display !== 'none' && e.target !== progressContainer && !progressContainer.contains(e.target)) {
            showScrubber();
        }
    });
    
    let originalSeekTime = null;
    
    progressContainer.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        
        switchToPreviewMode();
        
        const currentVideo = isPreviewMode ? videoPreview : videoEl;
        originalSeekTime = currentVideo.currentTime;
        
        if (currentVideo.duration) {
            const newTime = Math.min(currentVideo.currentTime + 0.5, currentVideo.duration);
            currentVideo.currentTime = newTime;
            

        }
        
        showScrubber();
        
        if (seekTimeout) {
            clearTimeout(seekTimeout);
        }
    });
    
    function handleSeekRelease(e) {
        if (e) {
            e.stopPropagation();
        }
        
        if (originalSeekTime !== null) {
            const currentVideo = isPreviewMode ? videoPreview : videoEl;
            currentVideo.currentTime = originalSeekTime;
            
            
            originalSeekTime = null;
        }
        
        if (seekTimeout) {
            clearTimeout(seekTimeout);
        }
        seekTimeout = setTimeout(() => {
            switchToLiveMode();
        }, 1500);
    }
    
    progressContainer.addEventListener('mouseup', handleSeekRelease);
    progressContainer.addEventListener('mouseleave', handleSeekRelease);
    
    progressContainer.addEventListener('touchstart', (e) => {
        e.stopPropagation();
        e.preventDefault();
        
        switchToPreviewMode();
        
        const currentVideo = isPreviewMode ? videoPreview : videoEl;
        originalSeekTime = currentVideo.currentTime;
        
        if (currentVideo.duration) {
            const newTime = Math.min(currentVideo.currentTime + 0.5, currentVideo.duration);
            currentVideo.currentTime = newTime;
            

        }
        
        showScrubber();
        
        if (seekTimeout) {
            clearTimeout(seekTimeout);
        }
    });
    
    progressContainer.addEventListener('touchend', handleSeekRelease);
    progressContainer.addEventListener('touchcancel', handleSeekRelease);
}

function showVideoScrubber() {
    const scrubber = document.getElementById('videoScrubber');
    if (scrubber) {
        scrubber.style.display = 'block';
    }
}

function hideVideoScrubber() {
    const scrubber = document.getElementById('videoScrubber');
    if (scrubber) {
        scrubber.style.display = 'none';
        scrubber.classList.add('hidden');
    }
    
    if (videoUpdateInterval) {
        clearInterval(videoUpdateInterval);
        videoUpdateInterval = null;
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        initVideoScrubber();
        initPlayPauseButton();
        restoreTimelineFromLocalStorage(); // Auto-restore timeline
    });
} else {
    initVideoScrubber();
    restoreTimelineFromLocalStorage(); // Auto-restore timeline
    initPlayPauseButton();
}


function showVideoControls() {
    const section = document.getElementById('videoControlSection');
    if (section) {
        section.style.display = 'block';
        videoTimeOffset = 0;
        updateVideoTimeDiff();
    }
}

function hideVideoControls() {
    const section = document.getElementById('videoControlSection');
    if (section) {
        section.style.display = 'none';
        videoTimeOffset = 0;
    }
}

function togglePreviewVideo() {
    console.log('📺 Video xem trước luôn hiển thị');
}

function skipVideoForward() {
    const scrubber = document.getElementById('adminVideoScrubber');
    const skipInput = document.getElementById('skipSecondsInput');
    const videoEl = document.getElementById('adminVideo');
    
    if (!scrubber || !isVideoPlaying) {
        alert('Vui lòng bật video và mở cửa sổ xem trước!');
        return;
    }
    
    const skipSeconds = skipInput ? parseInt(skipInput.value) : 10;
    
    if (isNaN(skipSeconds) || skipSeconds < 1) {
        alert('Vui lòng nhập số giây hợp lệ (từ 1-60)!');
        return;
    }
    
    const container = document.getElementById('previewVideoContainer');
    if (container.style.display === 'none' || !container.style.display) {
        togglePreviewVideo();
    }
    
    scrubber.currentTime += skipSeconds;
    
    console.log(`⏩ Video xem trước đã tua +${skipSeconds}s. Video trực tiếp vẫn ở: ${Math.floor(videoEl.currentTime)}s (KHÔNG bị ảnh hưởng)`);
    updateVideoTimeDiff();
}

function resetVideoTime() {
    const videoEl = document.getElementById('adminVideo');
    const scrubber = document.getElementById('adminVideoScrubber');
    
    if (!videoEl || !isVideoPlaying) {
        return;
    }
    
    if (scrubber) {
        scrubber.currentTime = videoEl.currentTime;
        console.log('🔄 Đã đặt video xem trước về cùng thời điểm với video trực tiếp');
    }
    
    updateVideoTimeDiff();
}

function updateVideoTimeDiff() {
    const diffSpan = document.getElementById('videoTimeDiff');
    const videoEl = document.getElementById('adminVideo');
    const scrubber = document.getElementById('adminVideoScrubber');
    
    if (!diffSpan) return;
    
    if (!scrubber || !videoEl || Math.abs(scrubber.currentTime - videoEl.currentTime) < 1) {
        diffSpan.innerHTML = '✅ Video trực tiếp: ĐANG PHÁT THỜI GIAN THỰC';
        diffSpan.style.color = '#4CAF50';
        diffSpan.style.fontWeight = 'bold';
    } else {
        const diff = Math.round(scrubber.currentTime - videoEl.currentTime);
        if (diff > 0) {
            diffSpan.innerHTML = `📺 Video trực tiếp: THỜI GIAN THỰC<br>🔍 Video xem trước: TUA TRƯỚC +${diff}s`;
        } else {
            diffSpan.innerHTML = `📺 Video trực tiếp: THỜI GIAN THỰC<br>🔍 Video xem trước: LÙI LẠI ${diff}s`;
        }
        diffSpan.style.color = '#FF9800';
        diffSpan.style.fontWeight = 'bold';
    }
}

function updatePreviewTransform() {
    const video = document.getElementById('adminVideoScrubber');
    const navControls = document.getElementById('previewNavigationControls');
    if (video) {
        video.style.transform = `translate(${previewTranslateX}px, ${previewTranslateY}px) scale(${previewZoomLevel})`;
        video.style.transformOrigin = 'center center';
    }
    if (navControls) {
        navControls.style.display = previewZoomLevel > 1 ? 'block' : 'none';
    }
}

function previewZoomIn() {
    if (previewZoomLevel < 3) {
        previewZoomLevel += 0.25;
        updatePreviewTransform();
        console.log('🔍+ Zoom preview:', previewZoomLevel);
    }
}

function previewZoomOut() {
    if (previewZoomLevel > 0.5) {
        previewZoomLevel -= 0.25;
        if (previewZoomLevel === 1) {
            previewTranslateX = 0;
            previewTranslateY = 0;
        }
        updatePreviewTransform();
        console.log('🔍- Zoom preview:', previewZoomLevel);
    }
}

function previewResetZoom() {
    previewZoomLevel = 1;
    previewTranslateX = 0;
    previewTranslateY = 0;
    updatePreviewTransform();
    console.log('🔄 Reset zoom preview');
}

function movePreviewUp() {
    if (previewZoomLevel > 1) {
        const moveStep = 20;
        const video = document.getElementById('adminVideoScrubber');
        const maxTranslate = (video.offsetHeight * (previewZoomLevel - 1)) / 2;
        previewTranslateY = Math.max(-maxTranslate, previewTranslateY - moveStep);
        updatePreviewTransform();
    }
}

function movePreviewDown() {
    if (previewZoomLevel > 1) {
        const moveStep = 20;
        const video = document.getElementById('adminVideoScrubber');
        const maxTranslate = (video.offsetHeight * (previewZoomLevel - 1)) / 2;
        previewTranslateY = Math.min(maxTranslate, previewTranslateY + moveStep);
        updatePreviewTransform();
    }
}

function movePreviewLeft() {
    if (previewZoomLevel > 1) {
        const moveStep = 20;
        const video = document.getElementById('adminVideoScrubber');
        const maxTranslate = (video.offsetWidth * (previewZoomLevel - 1)) / 2;
        previewTranslateX = Math.max(-maxTranslate, previewTranslateX - moveStep);
        updatePreviewTransform();
    }
}

function movePreviewRight() {
    if (previewZoomLevel > 1) {
        const moveStep = 20;
        const video = document.getElementById('adminVideoScrubber');
        const maxTranslate = (video.offsetWidth * (previewZoomLevel - 1)) / 2;
        previewTranslateX = Math.min(maxTranslate, previewTranslateX + moveStep);
        updatePreviewTransform();
    }
}


function initPreviewDraggable() {
    const container = document.getElementById('previewVideoContainer');
    
    if (!container) return;
    
    let isDragging = false;
    let offsetX = 0, offsetY = 0;
    
    function onTouchStart(e) {
        if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT' || e.target.tagName === 'VIDEO') {
            return;
        }
        
        isDragging = true;
        const touch = e.touches[0];
        const rect = container.getBoundingClientRect();
        
        offsetX = touch.clientX - rect.left;
        offsetY = touch.clientY - rect.top;
        
        container.style.cursor = 'grabbing';
        e.preventDefault();
    }
    
    function onTouchMove(e) {
        if (!isDragging) return;
        
        const touch = e.touches[0];
        const newX = touch.clientX - offsetX;
        const newY = touch.clientY - offsetY;
        
        container.style.left = newX + 'px';
        container.style.top = newY + 'px';
        container.style.bottom = 'auto';
        container.style.right = 'auto';
        
        e.preventDefault();
    }
    
    function onTouchEnd(e) {
        isDragging = false;
        container.style.cursor = 'move';
    }
    
    function onMouseDown(e) {
        if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT' || e.target.tagName === 'VIDEO') {
            return;
        }
        
        isDragging = true;
        const rect = container.getBoundingClientRect();
        
        offsetX = e.clientX - rect.left;
        offsetY = e.clientY - rect.top;
        
        container.style.cursor = 'grabbing';
        e.preventDefault();
    }
    
    function onMouseMove(e) {
        if (!isDragging) return;
        
        const newX = e.clientX - offsetX;
        const newY = e.clientY - offsetY;
        
        container.style.left = newX + 'px';
        container.style.top = newY + 'px';
        container.style.bottom = 'auto';
        container.style.right = 'auto';
        
        e.preventDefault();
    }
    
    function onMouseUp(e) {
        isDragging = false;
        container.style.cursor = 'move';
    }
    
    container.style.cursor = 'move';
    
    container.addEventListener('touchstart', onTouchStart, { passive: false });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd);
    
    container.addEventListener('mousedown', onMouseDown);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    
    console.log('✅ Khung video kéo HOÀN TOÀN TỰ DO - đến BẤT KỲ VỊ TRÍ NÀO bạn muốn');
}

function updatePreviewVideoTime() {
    const scrubber = document.getElementById('adminVideoScrubber');
    const timeSpan = document.getElementById('previewVideoTime');
    
    if (!scrubber || !timeSpan) return;
    
    const minutes = Math.floor(scrubber.currentTime / 60);
    const seconds = Math.floor(scrubber.currentTime % 60);
    const duration = scrubber.duration ? ` / ${Math.floor(scrubber.duration / 60)}:${String(Math.floor(scrubber.duration % 60)).padStart(2, '0')}` : '';
    
    timeSpan.textContent = `⏱️ ${minutes}:${String(seconds).padStart(2, '0')}${duration}`;
}

window.addEventListener('load', () => {
    initPreviewDraggable();
    
    const scrubber = document.getElementById('adminVideoScrubber');
    if (scrubber) {
        scrubber.addEventListener('timeupdate', updatePreviewVideoTime);
    }
    
    setupPiPAndFullscreenListeners();
});

function setupPiPAndFullscreenListeners() {
    const videoEl = document.getElementById('adminVideo');
    const cameraEl = document.getElementById('adminCamera');
    const previewContainer = document.getElementById('previewVideoContainer');
    
    if (videoEl) {
        videoEl.addEventListener('seeked', () => {
            console.log('⏩ Video đã tua xong - reset các điểm đã thực thi sau vị trí mới');
            const currentTime = videoEl.currentTime;
            
            // Xóa các marker đã trigger mà có thời gian LỚN HƠN thời gian hiện tại
            // Để khi video chạy đến đó nó sẽ trigger lại
            for (let key of triggeredMarkers) {
                const markerTime = parseFloat(key.split('-')[1]);
                if (markerTime > currentTime) {
                    triggeredMarkers.delete(key);
                }
            }
        });

        videoEl.addEventListener('enterpictureinpicture', () => {
            console.log('📺 Video vào Picture-in-Picture - đóng bảng điều khiển, giữ video xem trước');
            const panel = document.getElementById('controlPanel');
            const gearBtn = document.getElementById('settingsGearBtn');
            if (panel && panel.style.bottom === '0px') {
                panel.style.bottom = '-60%';
                gearBtn.style.transform = 'rotate(0deg)';
            }
            
            if (previewContainer && previewContainer.style.display !== 'none') {
                previewContainer.style.zIndex = '100000';
                console.log('🔍 Video xem trước vẫn hiển thị bên ngoài');
            }
        });
        
        videoEl.addEventListener('leavepictureinpicture', () => {
            console.log('📺 Video rời Picture-in-Picture');
            if (previewContainer) {
                previewContainer.style.zIndex = '99999';
            }
        });
    }
    
    if (cameraEl) {
        cameraEl.addEventListener('enterpictureinpicture', () => {
            console.log('📹 Camera vào Picture-in-Picture - đóng bảng điều khiển, giữ video xem trước');
            const panel = document.getElementById('controlPanel');
            const gearBtn = document.getElementById('settingsGearBtn');
            if (panel && panel.style.bottom === '0px') {
                panel.style.bottom = '-60%';
                gearBtn.style.transform = 'rotate(0deg)';
            }
            
            if (previewContainer && previewContainer.style.display !== 'none') {
                previewContainer.style.zIndex = '100000';
                console.log('🔍 Video xem trước vẫn hiển thị bên ngoài');
            }
        });
        
        cameraEl.addEventListener('leavepictureinpicture', () => {
            console.log('📹 Camera rời Picture-in-Picture');
            if (previewContainer) {
                previewContainer.style.zIndex = '99999';
            }
        });
    }
    
    document.addEventListener('fullscreenchange', () => {
        if (document.fullscreenElement) {
            console.log('🖥️ Vào chế độ fullscreen - đóng bảng điều khiển, giữ video xem trước');
            const panel = document.getElementById('controlPanel');
            const gearBtn = document.getElementById('settingsGearBtn');
            if (panel && panel.style.bottom === '0px') {
                panel.style.bottom = '-60%';
                gearBtn.style.transform = 'rotate(0deg)';
            }
            
            if (previewContainer && previewContainer.style.display !== 'none') {
                previewContainer.style.zIndex = '10000';
                console.log('🔍 Video xem trước vẫn hiển thị bên ngoài fullscreen');
            }
        } else {
            console.log('🖥️ Rời chế độ fullscreen');
            if (previewContainer) {
                previewContainer.style.zIndex = '99999';
            }
        }
    });
    
    console.log('✅ PiP and Fullscreen listeners đã được cài đặt - Video xem trước luôn nằm ngoài');
}

// Lưu số giây tự động ngưng cửa khi admin thay đổi
const autoCloseDelayInput = document.getElementById('autoCloseDelaySeconds');
const autoCloseDelaySlider = document.getElementById('autoCloseDelaySlider');

if (autoCloseDelayInput && autoCloseDelaySlider) {
    autoCloseDelayInput.addEventListener('input', function() {
        let val = parseInt(this.value);
        if (isNaN(val)) val = 0;
        if (val < 0) val = 0;
        if (val > 10) val = 10;
        this.value = val;
        syncModalDelay(val);
        console.log(`💾 Đã lưu thời gian tự động ngưng cửa: ${val} giây`);
    });

    autoCloseDelaySlider.addEventListener('input', function() {
        const val = this.value;
        autoCloseDelayInput.value = val;
        syncModalDelay(val);
        console.log(`💾 Đã lưu thời gian tự động ngưng cửa: ${val} giây`);
    });
    
    // Khôi phục giá trị khi load trang
    const savedValue = localStorage.getItem('autoCloseDelaySeconds');
    if (savedValue !== null) {
        autoCloseDelayInput.value = savedValue;
        autoCloseDelaySlider.value = savedValue;
    }
}

// ==================== TIMELINE MANAGEMENT ====================

let timelineMarkers = [];
let currentTimelineId = null; // ID của timeline hiện tại đang làm việc
let currentVideoName = '';
let timelineUpdateInterval = null;
let triggeredMarkers = new Set();
let seekStep = 1; // Bước tua mặc định: 1 giây
let autoModeStartTime = 0; // Thời điểm bắt đầu auto mode (timestamp)
let autoModeVideoOffset = 0; // Vị trí video khi bắt đầu auto mode
let autoModeInterval = null; // Interval cho auto mode

function updateTimelineProgress() {
    const video = document.getElementById('adminVideo');
    const progressBar = document.getElementById('timelineProgress');
    const timeDisplay = document.getElementById('timelineCurrentTime');
    const thumb = document.getElementById('timelineThumb');
    
    if (!video || !progressBar || !timeDisplay) return;
    
    const duration = video.duration || 0;
    
    // LUÔN LUÔN dùng thời gian thực của video - KHÔNG can thiệp
    const currentTime = video.currentTime || 0;
    
    if (duration > 0) {
        const percent = (currentTime / duration) * 100;
        progressBar.style.width = percent + '%';
        
        // Cập nhật vị trí chấm tròn
        if (thumb && !isDragging) {
            thumb.style.left = percent + '%';
        }
        
        // Tính thời gian hiển thị (bên trái)
        const currentMins = Math.floor(currentTime / 60);
        const currentSecs = Math.floor(currentTime % 60);
        const currentMs = Math.floor((currentTime % 1) * 10);
        
        // Luôn hiển thị duration (thời gian video) bên phải
        const durationMins = Math.floor(duration / 60);
        const durationSecs = Math.floor(duration % 60);
        
        timeDisplay.textContent = `${String(currentMins).padStart(2, '0')}:${String(currentSecs).padStart(2, '0')}.${currentMs} / ${String(durationMins).padStart(2, '0')}:${String(durationSecs).padStart(2, '0')}`;
    }
    
    // Kiểm tra và trigger các markers
    checkAndTriggerMarkers(currentTime);
}

function checkAndTriggerMarkers(currentTime) {
    const currentSecond = Math.floor(currentTime);
    
    // Nếu video đang tua (seeking), ta cần cẩn thận để không trigger hàng loạt
    const video = document.getElementById('adminVideo');
    if (video && video.seeking) return;

    timelineMarkers.forEach(marker => {
        const markerKey = `${marker.id}-${marker.time}`;
        
        // Nếu đã trigger rồi thì bỏ qua
        if (triggeredMarkers.has(markerKey)) return;
        
        // Kiểm tra xem đã đến thời điểm marker chưa
        // Khi video chạy bình thường, currentSecond sẽ tăng dần
        // Khi tua, ta cần reset triggeredMarkers (đã xử lý ở event 'seeked')
        if (Math.abs(currentTime - marker.time) <= 0.5) { // Dùng currentTime trực tiếp để chính xác hơn
            triggeredMarkers.add(markerKey);
            executeMarkerAction(marker);
        }
    });
}

// Hàm random xúc xắc theo kết quả Tài/Xỉu
function generateDiceForResult(resultType) {
    let dice1, dice2, dice3, total;
    let attempts = 0;
    const maxAttempts = 100;
    
    do {
        dice1 = Math.floor(Math.random() * 6) + 1;
        dice2 = Math.floor(Math.random() * 6) + 1;
        dice3 = Math.floor(Math.random() * 6) + 1;
        total = dice1 + dice2 + dice3;
        
        // Kiểm tra không phải Bảo (3 con giống nhau)
        const isBao = (dice1 === dice2 && dice2 === dice3);
        
        if (resultType === 'Xỉu') {
            // Xỉu: tổng 3-10, không phải Bảo
            if (total >= 3 && total <= 10 && !isBao) {
                break;
            }
        } else if (resultType === 'Tài') {
            // Tài: tổng 11-18, không phải Bảo
            if (total >= 11 && total <= 18 && !isBao) {
                break;
            }
        }
        
        attempts++;
    } while (attempts < maxAttempts);
    
    return { dice1, dice2, dice3, total };
}

function executeMarkerAction(marker) {
    console.log(`⏱️ Thực thi marker: ${marker.type} tại ${marker.time}s`);
    
    const video = document.getElementById('adminVideo');
    
    switch(marker.type) {
        case 'open':
            // TÍNH THỜI GIAN ĐỘNG từ thời gian video HIỆN TẠI (không phải marker.time)
            const currentVideoTime = video ? Math.round(video.currentTime) : marker.time;
            
            // Tìm sự kiện 'close' tiếp theo để tính thời gian
            const nextCloseMarker = timelineMarkers.find(m => 
                m.type === 'close' && m.time > currentVideoTime
            );
            
            let durationSeconds = null;
            if (nextCloseMarker) {
                // TÍNH TỪ THỜI GIAN HIỆN TẠI của video, không phải marker.time
                durationSeconds = Math.max(1, Math.round(nextCloseMarker.time - currentVideoTime));
                console.log(`📅 Timeline ĐỘNG: hiện tại (${currentVideoTime}s) → close (${nextCloseMarker.time}s) = ${durationSeconds}s`);
                console.log(`🔒 Người chơi sẽ tự động khóa nút sau ${durationSeconds - 1}s (trước ngưng cửa 1s)`);
            } else {
                console.warn(`⚠️ Không tìm thấy sự kiện 'close' sau ${currentVideoTime}s - chờ admin thủ công`);
                showNotification(`⚠️ Timeline thiếu 'close' - chờ admin ngưng cửa thủ công`);
            }
            
            openBetting(true, durationSeconds); // fromTimeline = true, với thời gian tính động
            showNotification('🔓 Tự động MỞ CỬA!');
            break;
        case 'close':
            // 🛡️ BỎ QUA MARKER 'close' NẾU VỪA MỞ CỬA TRONG VÒNG 1 GIÂY
            const timeSinceOpen = Date.now() - lastOpenBettingTime;
            const guardWindowMs = 1000; // Giảm xuống 1 giây để linh hoạt hơn
            
            if (timeSinceOpen < guardWindowMs) {
                console.log(`🛡️ BỎ QUA marker 'close' - Vừa mở cửa ${(timeSinceOpen/1000).toFixed(1)}s trước (cần ${guardWindowMs/1000}s)`);
                showNotification(`🛡️ Bỏ qua đóng cửa - Đang trong thời gian bảo vệ`);
                break;
            }
            
            closeBetting();
            showNotification('🔒 Tự động NGỪNG CỬA!');
            break;
        case 'announce':
            // ƯU TIÊN: Nếu chế độ tự động điều khiển BẬT và đã chọn kết quả → dùng kết quả tự động
            // Điều này cho phép tỉ lệ người thua hoạt động ngay cả khi timeline có dữ liệu sẵn
            if (autoControlIntensity > 0 && adminSelectedResult) {
                // Dùng kết quả từ tự động điều khiển (TỈ LỆ NGƯỜI THUA)
                const { dice1, dice2, dice3, total } = generateDiceForResult(adminSelectedResult);
                
                console.log(`🎯 TỰ ĐỘNG ĐIỀU KHIỂN: ${adminSelectedResult} → ${dice1}-${dice2}-${dice3} = ${total}`);
                console.log(`📊 Ưu tiên tỉ lệ người thua thay vì dữ liệu timeline`);
                
                // Cập nhật các biến dice đã chọn
                selectedDice1 = dice1;
                selectedDice2 = dice2;
                selectedDice3 = dice3;
                
                // Cập nhật UI hiển thị dice đã chọn trên admin
                updateAdminDiceDisplay(dice1, dice2, dice3);
                
                // Cập nhật AUTO MODE dice display
                updateAutoModeDiceDisplay(dice1, dice2, dice3);
                
                // Gửi dice selection tới tất cả người chơi
                socket.emit('adminDiceSelected', {
                    dice1: dice1,
                    dice2: dice2,
                    dice3: dice3
                });
                
                // Hiển thị kết quả dice trên admin
                calculateDiceTotal();
                
                // Chọn số và công bố tự động
                selectNumber(total);
                setTimeout(() => {
                    announceSelectedNumber(true); // fromTimeline = true
                    showNotification(`🎯 Công bố TỰ ĐỘNG: ${adminSelectedResult} → ${dice1}-${dice2}-${dice3} = ${total}!`);
                    
                    // Reset lựa chọn sau khi công bố
                    adminSelectedResult = null;
                }, 500);
                
            } else if (marker.dice && marker.dice.length === 3) {
                // Dùng xúc xắc từ timeline (khi không có tự động điều khiển)
                const [dice1, dice2, dice3] = marker.dice;
                const total = marker.total;
                
                console.log(`🎲 Dùng dữ liệu timeline: ${dice1}-${dice2}-${dice3} = ${total}`);
                
                // Xác định kết quả Tài/Xỉu
                const result = (total >= 11) ? 'Tài' : 'Xỉu';
                
                // Cập nhật các biến dice đã chọn
                selectedDice1 = dice1;
                selectedDice2 = dice2;
                selectedDice3 = dice3;
                
                // Cập nhật UI hiển thị dice đã chọn trên admin
                updateAdminDiceDisplay(dice1, dice2, dice3);
                
                // Cập nhật AUTO MODE dice display
                updateAutoModeDiceDisplay(dice1, dice2, dice3);
                
                // Gửi dice selection tới tất cả người chơi
                socket.emit('adminDiceSelected', {
                    dice1: dice1,
                    dice2: dice2,
                    dice3: dice3
                });
                
                // Hiển thị kết quả dice trên admin
                calculateDiceTotal();
                
                // Chọn số và công bố tự động
                selectNumber(total);
                setTimeout(() => {
                    announceSelectedNumber(true); // fromTimeline = true
                    showNotification(`📢 Công bố: ${dice1}-${dice2}-${dice3} = ${total} (${result})!`);
                    
                    // AUTO MODE: KHÔNG TUA VIDEO - để video chạy tự nhiên
                    // Video sẽ tự chạy theo timeline, không can thiệp
                    
                    // Reset lựa chọn sau khi công bố
                    adminSelectedResult = null;
                }, 500);
                
            } else if (adminSelectedResult) {
                // Chỉ random khi KHÔNG có dữ liệu timeline
                const { dice1, dice2, dice3, total } = generateDiceForResult(adminSelectedResult);
                
                console.log(`🎲 Random theo lệnh ${adminSelectedResult}: ${dice1}-${dice2}-${dice3} = ${total}`);
                
                // Cập nhật các biến dice đã chọn
                selectedDice1 = dice1;
                selectedDice2 = dice2;
                selectedDice3 = dice3;
                
                // Cập nhật UI hiển thị dice đã chọn trên admin
                updateAdminDiceDisplay(dice1, dice2, dice3);
                
                // Cập nhật AUTO MODE dice display
                updateAutoModeDiceDisplay(dice1, dice2, dice3);
                
                // Gửi dice selection tới tất cả người chơi
                socket.emit('adminDiceSelected', {
                    dice1: dice1,
                    dice2: dice2,
                    dice3: dice3
                });
                
                // Hiển thị kết quả dice trên admin
                calculateDiceTotal();
                
                // Chọn số và công bố tự động
                selectNumber(total);
                setTimeout(() => {
                    announceSelectedNumber(true); // fromTimeline = true
                    showNotification(`📢 Công bố ${adminSelectedResult}: ${dice1}-${dice2}-${dice3} = ${total}!`);
                    // Reset lựa chọn sau khi công bố
                    adminSelectedResult = null;
                }, 500);
            }
            break;
    }
}

function startTimelineUpdate() {
    if (timelineUpdateInterval) {
        clearInterval(timelineUpdateInterval);
    }
    timelineUpdateInterval = setInterval(updateTimelineProgress, 200);
}

function stopTimelineUpdate() {
    if (timelineUpdateInterval) {
        clearInterval(timelineUpdateInterval);
        timelineUpdateInterval = null;
    }
}

let isDragging = false;

function seekDelta(seconds) {
    const video = document.getElementById('adminVideo');
    if (!video || !video.duration) {
        showNotification('⚠️ Vui lòng phát video trước!');
        return;
    }
    
    // Tối ưu: Seek nhanh hơn bằng cách set currentTime trực tiếp
    const newTime = Math.max(0, Math.min(video.duration, video.currentTime + seconds));
    
    // Sử dụng requestAnimationFrame để đảm bảo smooth seeking
    requestAnimationFrame(() => {
        video.currentTime = newTime;
        
        // Clear triggered markers để có thể trigger lại
        triggeredMarkers.clear();
        
        // Giữ nguyên vị trí zoom/pan khi seek
        applyZoom();
        
        // Cập nhật timeline progress với debounce thấp hơn
        if (window.seekDebounceTimeout) {
            clearTimeout(window.seekDebounceTimeout);
        }
        window.seekDebounceTimeout = setTimeout(() => {
            updateTimelineProgress();
        }, 50); // Giảm từ mặc định xuống 50ms để responsive hơn
        
        // 🔄 ĐỒNG BỘ thời gian video cho Player
        syncVideoTimeToPlayers(newTime);
    });
    
    const mins = Math.floor(newTime / 60);
    const secs = Math.floor(newTime % 60);
    const ms = Math.floor((newTime % 1) * 1000);
    
    let displaySeconds = seconds;
    if (Math.abs(seconds) < 1) {
        displaySeconds = (seconds * 1000).toFixed(0) + 'ms';
    } else {
        displaySeconds = (seconds > 0 ? '+' : '') + seconds + 's';
    }
    
    console.log(`⏩ ${displaySeconds} → ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`);
}

function seekBackward() {
    const video = document.getElementById('adminVideo');
    if (video && !video.paused) {
        video.pause();
        isManuallyPaused = true;
        const btn = document.getElementById('playPauseBtn');
        if (btn) btn.textContent = '▶';
    }
    seekDelta(-seekStep);
}

function seekForward() {
    const video = document.getElementById('adminVideo');
    if (video && !video.paused) {
        video.pause();
        isManuallyPaused = true;
        const btn = document.getElementById('playPauseBtn');
        if (btn) btn.textContent = '▶';
    }
    seekDelta(seekStep);
}

function setSeekStep(step) {
    seekStep = step;
    
    // Cập nhật UI để highlight nút đang chọn
    document.querySelectorAll('.seek-step-btn').forEach(btn => {
        btn.classList.remove('active-step');
    });
    
    const activeBtn = document.querySelector(`.seek-step-btn[data-step="${step}"]`);
    if (activeBtn) {
        activeBtn.classList.add('active-step');
    }
    
    console.log(`⏩ Đã đặt bước tua: ${step}s`);
}

let seekingInterval = null;

function startSeekingBackward() {
    const video = document.getElementById('adminVideo');
    if (video && !video.paused) {
        video.pause();
        isManuallyPaused = true;
        const btn = document.getElementById('playPauseBtn');
        if (btn) btn.textContent = '▶';
    }
    
    stopSeeking();
    
    seekingInterval = setInterval(() => {
        seekDelta(-0.1);
    }, 50);
}

function startSeekingForward() {
    const video = document.getElementById('adminVideo');
    if (video && !video.paused) {
        video.pause();
        isManuallyPaused = true;
        const btn = document.getElementById('playPauseBtn');
        if (btn) btn.textContent = '▶';
    }
    
    stopSeeking();
    
    seekingInterval = setInterval(() => {
        seekDelta(0.1);
    }, 50);
}

function stopSeeking() {
    if (seekingInterval) {
        clearInterval(seekingInterval);
        seekingInterval = null;
    }
}

function togglePlayPause() {
    const video = document.getElementById('adminVideo');
    const btn = document.getElementById('playPauseBtn');
    
    if (!video) {
        showNotification('⚠️ Vui lòng tải video trước!');
        return;
    }
    
    console.log('🎬 Toggle Play/Pause - Trạng thái hiện tại:', video.paused ? 'PAUSED' : 'PLAYING');
    
    if (video.paused) {
        console.log('▶️ Đang phát video...');
        isManuallyPaused = false;
        video.play().then(() => {
            console.log('✅ Video đã phát thành công');
        }).catch(err => {
            console.error('❌ Lỗi phát video:', err);
        });
    } else {
        console.log('⏸ Đang tạm dừng video...');
        isManuallyPaused = true;
        video.pause();
        console.log('✅ Video đã tạm dừng');
    }
}

function updatePlayPauseButton() {
    const video = document.getElementById('adminVideo');
    const btn = document.getElementById('playPauseBtn');
    
    if (!video || !btn) return;
    
    if (video.paused) {
        btn.textContent = '▶';
        btn.style.background = '#4CAF50';
        btn.style.boxShadow = '0 0 10px rgba(76,175,80,0.5)';
    } else {
        btn.textContent = '⏸';
        btn.style.background = '#FF9800';
        btn.style.boxShadow = '0 0 10px rgba(255,152,0,0.5)';
    }
}

function initPlayPauseButton() {
    const video = document.getElementById('adminVideo');
    
    if (!video) return;
    
    video.addEventListener('play', updatePlayPauseButton);
    video.addEventListener('pause', updatePlayPauseButton);
    video.addEventListener('loadedmetadata', updatePlayPauseButton);
    
    console.log('✅ Play/Pause button đã được khởi tạo');
}

function seekToPosition(event) {
    const seekbar = document.getElementById('timelineSeekbar');
    const video = document.getElementById('adminVideo');
    const thumb = document.getElementById('timelineThumb');
    
    if (!seekbar || !video || !video.duration) return;
    
    // Không seek nếu click vào chấm tròn
    if (event.target === thumb) return;
    
    const rect = seekbar.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const percent = Math.max(0, Math.min(100, (clickX / rect.width) * 100));
    const newTime = (percent / 100) * video.duration;
    
    video.currentTime = newTime;
    
    // Reset triggered markers khi seek
    triggeredMarkers.clear();
    console.log('🔄 Đã reset timeline triggers do seek');
    
    // Giữ nguyên vị trí zoom/pan khi seek
    applyZoom();
    
    updateTimelineProgress();
    const mins = Math.floor(newTime / 60);
    const secs = Math.floor(newTime % 60);
    const ms = Math.floor((newTime % 1) * 10);
    console.log(`⏩ Chuyển đến: ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${ms}`);
    
    // 🔄 ĐỒNG BỘ thời gian video cho Player
    syncVideoTimeToPlayers(newTime);
}

function startDrag(event) {
    event.preventDefault();
    event.stopPropagation();
    isDragging = true;
    
    const thumb = document.getElementById('timelineThumb');
    if (thumb) {
        thumb.style.cursor = 'grabbing';
        thumb.style.transform = 'translate(-50%, -50%) scale(1.2)';
    }
    
    document.addEventListener('mousemove', onDrag);
    document.addEventListener('mouseup', stopDrag);
    document.addEventListener('touchmove', onDrag);
    document.addEventListener('touchend', stopDrag);
}

function onDrag(event) {
    if (!isDragging) return;
    
    const seekbar = document.getElementById('timelineSeekbar');
    const video = document.getElementById('adminVideo');
    const thumb = document.getElementById('timelineThumb');
    
    if (!seekbar || !video || !video.duration || !thumb) return;
    
    const rect = seekbar.getBoundingClientRect();
    const x = (event.touches ? event.touches[0].clientX : event.clientX) - rect.left;
    const percent = Math.max(0, Math.min(100, (x / rect.width) * 100));
    const newTime = (percent / 100) * video.duration;
    
    video.currentTime = newTime;
    thumb.style.left = percent + '%';
    
    // Reset triggered markers khi drag
    triggeredMarkers.clear();
    
    // Giữ nguyên vị trí zoom/pan khi drag
    applyZoom();
    
    updateTimelineProgress();
}

function stopDrag(event) {
    if (!isDragging) return;
    
    isDragging = false;
    
    const thumb = document.getElementById('timelineThumb');
    if (thumb) {
        thumb.style.cursor = 'grab';
        thumb.style.transform = 'translate(-50%, -50%) scale(1)';
    }
    
    document.removeEventListener('mousemove', onDrag);
    document.removeEventListener('mouseup', stopDrag);
    document.removeEventListener('touchmove', onDrag);
    document.removeEventListener('touchend', stopDrag);
    
    // Đảm bảo vị trí zoom/pan vẫn giữ nguyên sau khi dừng drag
    applyZoom();
    
    console.log('🔄 Đã dừng kéo thanh tua');
    
    // 🔄 ĐỒNG BỘ thời gian video cho Player khi kéo xong
    const video = document.getElementById('adminVideo');
    if (video) {
        syncVideoTimeToPlayers(video.currentTime);
    }
}

function showSeekbarTime(event) {
    const seekbar = document.getElementById('timelineSeekbar');
    const video = document.getElementById('adminVideo');
    
    if (!seekbar || !video || !video.duration) return;
    
    const rect = seekbar.getBoundingClientRect();
    const x = (event.touches ? event.touches[0].clientX : event.clientX) - rect.left;
    const percent = Math.max(0, Math.min(1, x / rect.width));
    const hoverTime = percent * video.duration;
    
    let tooltip = document.getElementById('seekbarTooltip');
    if (!tooltip) {
        tooltip = document.createElement('div');
        tooltip.id = 'seekbarTooltip';
        tooltip.style.cssText = `
            position: absolute;
            background: rgba(0,0,0,0.9);
            color: #ffd700;
            padding: 4px 8px;
            border-radius: 4px;
            font-size: 11px;
            font-weight: bold;
            pointer-events: none;
            z-index: 1000;
            white-space: nowrap;
            border: 1px solid #ffd700;
        `;
        seekbar.appendChild(tooltip);
    }
    
    const mins = Math.floor(hoverTime / 60);
    const secs = Math.floor(hoverTime % 60);
    const ms = Math.floor((hoverTime % 1) * 10);
    tooltip.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${ms}`;
    tooltip.style.left = `${percent * 100}%`;
    tooltip.style.top = '-25px';
    tooltip.style.transform = 'translateX(-50%)';
    tooltip.style.display = 'block';
}

let previewThrottleTimeout = null;
let lastPreviewTime = -1;

function showSeekbarTimeWithPreview(event) {
    const seekbar = document.getElementById('timelineSeekbar');
    const video = document.getElementById('adminVideo');
    const scrubber = document.getElementById('adminVideoScrubber');
    const preview = document.getElementById('seekbarPreview');
    const canvas = document.getElementById('previewCanvas');
    const previewTime = document.getElementById('previewTime');
    
    if (!seekbar || !video || !video.duration) return;
    
    const rect = seekbar.getBoundingClientRect();
    const x = (event.touches ? event.touches[0].clientX : event.clientX) - rect.left;
    const percent = Math.max(0, Math.min(1, x / rect.width));
    const hoverTime = percent * video.duration;
    
    // Hiển thị thời gian chính xác đến 0.002s (2ms)
    const mins = Math.floor(hoverTime / 60);
    const secs = Math.floor(hoverTime % 60);
    const ms = Math.floor((hoverTime % 1) * 1000);
    if (previewTime) {
        previewTime.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
    }
    
    // Hiển thị preview ở vị trí hover
    if (preview) {
        preview.style.display = 'block';
        preview.style.left = `${percent * 100}%`;
    }
    
    // Vẽ frame preview từ video scrubber (throttle để tránh lag)
    if (canvas && scrubber && scrubber.duration > 0 && scrubber.readyState >= 2) {
        const timeDiff = Math.abs(hoverTime - lastPreviewTime);
        
        // Chỉ update khi di chuyển ít nhất 0.5s để tránh lag
        if (timeDiff > 0.5) {
            if (previewThrottleTimeout) {
                clearTimeout(previewThrottleTimeout);
            }
            
            previewThrottleTimeout = setTimeout(() => {
                const ctx = canvas.getContext('2d');
                const originalTime = scrubber.currentTime;
                
                // Seek scrubber video để capture frame
                scrubber.currentTime = hoverTime;
                lastPreviewTime = hoverTime;
                
                // Vẽ ngay khi seek xong
                const drawFrame = () => {
                    try {
                        if (scrubber.readyState >= 2) {
                            ctx.drawImage(scrubber, 0, 0, canvas.width, canvas.height);
                        }
                    } catch (e) {
                        console.log('Preview draw error:', e);
                    }
                    scrubber.removeEventListener('seeked', drawFrame);
                };
                
                scrubber.addEventListener('seeked', drawFrame);
            }, 100);
        }
    }
}

function hideSeekbarTime() {
    const tooltip = document.getElementById('seekbarTooltip');
    const preview = document.getElementById('seekbarPreview');
    
    if (tooltip) {
        tooltip.style.display = 'none';
    }
    if (preview) {
        preview.style.display = 'none';
    }
}

let timelineDiceSelection = {
    dice1: null,
    dice2: null,
    dice3: null,
    markerTime: 0,
    markerType: ''
};

function syncTimelineDiceRow(row, value) {
    const rowEl = document.getElementById(`timelineDiceRow${row}`);
    if (!rowEl) return;
    
    rowEl.querySelectorAll('.dice-icon-btn').forEach(d => d.classList.remove('selected'));
    const diceBtn = rowEl.querySelector(`.dice-${value}`);
    if (diceBtn) {
        diceBtn.classList.add('selected');
    }
    
    updateTimelineDiceResult();
}

function syncMainDiceRow(row, value) {
    const rowEl = document.getElementById(`diceRow${row}`);
    if (!rowEl) return;
    
    rowEl.querySelectorAll('.dice-icon-btn').forEach(d => d.classList.remove('selected'));
    const diceBtn = rowEl.querySelector(`.dice-${value}`);
    if (diceBtn) {
        diceBtn.classList.add('selected');
    }
}

function syncModalDelay(val) {
    const delayDisplay = document.getElementById('modalDelayDisplay');
    if (delayDisplay) delayDisplay.textContent = val + 's';
    
    // Tìm input chính xác để đồng bộ
    const mainInput = document.getElementById('autoCloseDelaySeconds');
    const mainSlider = document.getElementById('autoCloseDelaySlider');
    const mainValueDisplay = document.getElementById('autoCloseDelayValue');
    const modalSlider = document.getElementById('modalAutoCloseDelaySlider');
    
    if (mainInput) mainInput.value = val;
    if (mainSlider) mainSlider.value = val;
    if (modalSlider) modalSlider.value = val;
    if (mainValueDisplay) mainValueDisplay.textContent = val + 's';
    
    localStorage.setItem('autoCloseDelaySeconds', val);
    console.log(`⏱️ Đồng bộ delay: ${val}s`);
}

function selectTimelineDice(row, value) {
    if (row === 1) {
        timelineDiceSelection.dice1 = value;
        selectedDice1 = value;
        syncMainDiceRow(1, value);
        const rowEl = document.getElementById('timelineDiceRow1');
        rowEl.querySelectorAll('.dice-icon-btn').forEach(d => d.classList.remove('selected'));
        event.target.closest('.dice-icon-btn').classList.add('selected');
    } else if (row === 2) {
        timelineDiceSelection.dice2 = value;
        selectedDice2 = value;
        syncMainDiceRow(2, value);
        const rowEl = document.getElementById('timelineDiceRow2');
        rowEl.querySelectorAll('.dice-icon-btn').forEach(d => d.classList.remove('selected'));
        event.target.closest('.dice-icon-btn').classList.add('selected');
    } else if (row === 3) {
        timelineDiceSelection.dice3 = value;
        selectedDice3 = value;
        syncMainDiceRow(3, value);
        const rowEl = document.getElementById('timelineDiceRow3');
        rowEl.querySelectorAll('.dice-icon-btn').forEach(d => d.classList.remove('selected'));
        event.target.closest('.dice-icon-btn').classList.add('selected');
    }
    
    updateTimelineDiceResult();
    calculateDiceTotal();
}

function updateTimelineDiceResult() {
    const resultDiv = document.getElementById('timelineDiceResult');
    const resultText = document.getElementById('timelineDiceResultText');
    
    if (timelineDiceSelection.dice1 !== null && 
        timelineDiceSelection.dice2 !== null && 
        timelineDiceSelection.dice3 !== null) {
        
        const total = timelineDiceSelection.dice1 + timelineDiceSelection.dice2 + timelineDiceSelection.dice3;
        let resultType = '';
        if (total >= 3 && total <= 10) {
            resultType = 'XỈU';
        } else if (total >= 11 && total <= 18) {
            resultType = 'TÀI';
        }
        const parity = total % 2 === 0 ? 'CHẴN' : 'LẺ';
        
        resultDiv.style.display = 'block';
        resultText.innerHTML = `
            🎲 ${timelineDiceSelection.dice1} - ${timelineDiceSelection.dice2} - ${timelineDiceSelection.dice3} = <strong>${total}</strong><br>
            <span style="font-size: 20px; color: #FF9800;">${resultType} - ${parity}</span>
        `;
    } else {
        resultDiv.style.display = 'none';
    }
}

function closeTimelineDiceModal() {
    document.getElementById('timelineDiceModal').style.display = 'none';
    
    // Reset selections
    timelineDiceSelection = { dice1: null, dice2: null, dice3: null, markerTime: 0, markerType: '' };
    document.querySelectorAll('#timelineDiceRow1 .dice-icon-btn, #timelineDiceRow2 .dice-icon-btn, #timelineDiceRow3 .dice-icon-btn').forEach(d => {
        d.classList.remove('selected');
    });
    document.getElementById('timelineDiceResult').style.display = 'none';
}

function confirmTimelineDice() {
    if (timelineDiceSelection.dice1 === null || 
        timelineDiceSelection.dice2 === null || 
        timelineDiceSelection.dice3 === null) {
        showNotification('❌ Vui lòng chọn đủ 3 viên xúc xắc!');
        return;
    }
    
    const announceTime = timelineDiceSelection.markerTime;
    
    // Tự động thêm "Ngưng Cửa" TRƯỚC điểm "Công Bố" dựa trên thanh trượt
    const savedDelay = localStorage.getItem('autoCloseDelaySeconds') || 5;
    const delaySeconds = parseInt(savedDelay);
    const closeTime = Math.max(0, announceTime - delaySeconds);
    
    console.log(`⏱️ Đã đặt điểm Ngưng Cửa tại ${closeTime}s (${delaySeconds}s trước khi Công Bố tại ${announceTime}s)`);
    
    const closeMarker = {
        time: closeTime,
        type: 'close',
        id: Date.now(),
        autoAdded: true
    };
    
    const marker = {
        time: announceTime,
        type: timelineDiceSelection.markerType,
        id: Date.now() + 1,
        dice: [timelineDiceSelection.dice1, timelineDiceSelection.dice2, timelineDiceSelection.dice3],
        total: timelineDiceSelection.dice1 + timelineDiceSelection.dice2 + timelineDiceSelection.dice3
    };
    
    // Thêm cả 2 markers
    timelineMarkers.push(closeMarker);
    timelineMarkers.push(marker);
    timelineMarkers.sort((a, b) => a.time - b.time);
    
    renderTimelineMarkers();
    renderMarkersList();
    saveTimelineToLocalStorage(); // Auto-save to localStorage
    autoSaveToDatabase(); // Auto-save to database
    
    // TỰ ĐỘNG TUA VIDEO về điểm "Ngưng Cửa" để xem lại
    const video = document.getElementById('adminVideo');
    if (video && video.duration) {
        video.currentTime = closeTime;
        
        // Nếu đang ở auto mode, cập nhật lại offset để đồng bộ
        if (isAutoMode) {
            autoModeVideoOffset = closeTime;
            autoModeStartTime = Date.now();
            triggeredMarkers.clear();
        }
        
        updateTimelineProgress();
        
        // 🔄 ĐỒNG BỘ thời gian video cho Player
        syncVideoTimeToPlayers(closeTime);
    }
    
    let msg = `✅ Đã thêm "Công Bố" tại ${formatTime(marker.time)}`;
    msg += ` - Kết quả: ${marker.dice.join('-')} (${marker.total})`;
    msg += `\n✅ Tự động thêm "Ngưng Cửa" tại ${formatTime(closeTime)} (trước ${delaySeconds}s)`;
    msg += `\n▶️ Video đã tua về ${formatTime(closeTime)} để xem lại`;
    showNotification(msg);
    
    closeTimelineDiceModal();
}

function openTimelineDiceModal(time) {
    timelineDiceSelection.markerTime = time;
    timelineDiceSelection.dice1 = null;
    timelineDiceSelection.dice2 = null;
    timelineDiceSelection.dice3 = null;
    
    // Đồng bộ slider trong modal với giá trị hiện tại
    const savedDelay = localStorage.getItem('autoCloseDelaySeconds') || 5;
    const modalSlider = document.getElementById('modalAutoCloseDelaySlider');
    const modalDisplay = document.getElementById('modalDelayDisplay');
    if (modalSlider) modalSlider.value = savedDelay;
    if (modalDisplay) modalDisplay.textContent = savedDelay + 's';

    document.getElementById('timelineDiceResult').style.display = 'none';
    document.getElementById('timelineDiceModal').style.display = 'flex';
    
    // Reset selection visual
    document.querySelectorAll('#timelineDiceModal .dice-icon-btn').forEach(btn => btn.classList.remove('selected'));
}

function addTimelineMarker(type) {
    const video = document.getElementById('adminVideo');
    let currentTime = 0;
    
    // Nếu có video đang phát, lấy thời gian từ video
    if (video && video.duration) {
        currentTime = Math.floor(video.currentTime);
    } else {
        // Không có video - nhập thời gian thủ công
        const inputTime = prompt('Nhập thời gian (giây) cho sự kiện này:', '0');
        if (inputTime === null) return; // User cancelled
        currentTime = parseInt(inputTime);
        if (isNaN(currentTime) || currentTime < 0) {
            showNotification('❌ Thời gian không hợp lệ!');
            return;
        }
    }
    
    // Nếu là công bố, mở modal chọn xúc xắc
    if (type === 'announce') {
        openTimelineDiceModal(currentTime);
        timelineDiceSelection.markerType = type;
        return;
    }
    
    // Các loại marker khác (open, close) thêm trực tiếp
    const marker = {
        time: currentTime,
        type: type,
        id: Date.now()
    };
    
    timelineMarkers.push(marker);
    timelineMarkers.sort((a, b) => a.time - b.time);
    
    renderTimelineMarkers();
    renderMarkersList();
    saveTimelineToLocalStorage(); // Auto-save to localStorage
    autoSaveToDatabase(); // Auto-save to database
    
    const typeNames = {
        'open': 'Mở Cửa',
        'close': 'Ngừng Cửa',
        'announce': 'Công Bố'
    };
    
    let msg = `✅ Đã thêm "${typeNames[type]}" tại ${formatTime(currentTime)}`;
    showNotification(msg);
}

function renderTimelineMarkers() {
    const markersContainer = document.getElementById('timelineMarkers');
    const video = document.getElementById('adminVideo');
    
    if (!markersContainer || !video) return;
    
    markersContainer.innerHTML = '';
    const duration = video.duration || 1;
    
    timelineMarkers.forEach(marker => {
        const markerEl = document.createElement('div');
        const percent = (marker.time / duration) * 100;
        
        const colors = {
            'open': '#4CAF50',
            'close': '#f44336',
            'announce': '#FF9800'
        };
        
        const icons = {
            'open': '🔓',
            'close': '🔒',
            'announce': '📢'
        };
        
        markerEl.style.cssText = `
            position: absolute;
            left: ${percent}%;
            top: 50%;
            transform: translateY(-50%);
            width: 4px;
            height: 32px;
            background: ${colors[marker.type]};
            cursor: pointer;
            z-index: 50;
            border-radius: 2px;
            box-shadow: 0 0 8px ${colors[marker.type]};
        `;
        
        markerEl.title = `${icons[marker.type]} ${marker.type} - ${formatTime(marker.time)}`;
        markerEl.onclick = (e) => {
            e.stopPropagation();
            video.currentTime = marker.time;
            updateTimelineProgress();
            // 🔄 ĐỒNG BỘ thời gian video cho Player
            syncVideoTimeToPlayers(marker.time);
        };
        
        const label = document.createElement('div');
        label.textContent = icons[marker.type];
        label.style.cssText = `
            position: absolute;
            top: -28px;
            left: -10px;
            font-size: 18px;
            pointer-events: none;
            filter: drop-shadow(0 0 3px rgba(0,0,0,0.8));
        `;
        markerEl.appendChild(label);
        
        markersContainer.appendChild(markerEl);
    });
}

function renderMarkersList() {
    const listContent = document.getElementById('markerListContent');
    const listContentBottom = document.getElementById('markerListContentBottom');
    const listContentAuto = document.getElementById('markerListContentAuto');
    
    if (!listContent && !listContentBottom && !listContentAuto) return;
    
    const emptyMessage = '<div style="color: #999; text-align: center; padding: 10px;">Chưa có sự kiện nào</div>';
    
    if (timelineMarkers.length === 0) {
        if (listContent) listContent.innerHTML = emptyMessage;
        if (listContentBottom) listContentBottom.innerHTML = emptyMessage;
        if (listContentAuto) listContentAuto.innerHTML = emptyMessage;
        return;
    }
    
    const icons = {
        'open': '🔓',
        'close': '🔒',
        'announce': ''
    };
    
    const names = {
        'open': 'Mở Cửa',
        'close': 'Ngừng Cửa',
        'announce': ''
    };
    
    // HTML CONTENT ĐẦY ĐỦ - cho bản AUTO (hiển thị tất cả sự kiện)
    const htmlContentFull = timelineMarkers.map((marker, index) => {
        let label = '';
        let bgColor = 'rgba(255,255,255,0.1)';
        
        if (marker.type === 'announce' && marker.dice) {
            const resultText = marker.total >= 3 && marker.total <= 10 ? 'Xỉu' : marker.total >= 11 && marker.total <= 18 ? 'Tài' : '';
            bgColor = marker.total >= 3 && marker.total <= 10 ? '#1565C0' : marker.total >= 11 && marker.total <= 18 ? '#C62828' : 'rgba(255,255,255,0.1)';
            label = `- ${formatTime(marker.time)} <span style="color: #ffd700; font-weight: bold; font-size: 16px;">[${marker.dice.join('-')}=${marker.total}]</span> ${resultText}`;
        } else {
            label = `${icons[marker.type]} ${names[marker.type]} - ${formatTime(marker.time)}`;
        }
        
        return `
            <div id="marker-item-${marker.id}" data-marker-id="${marker.id}" data-marker-time="${marker.time}" data-marker-type="${marker.type}" style="display: flex; justify-content: space-between; align-items: center; padding: 8px; background: ${bgColor}; border-radius: 5px; margin-bottom: 5px; color: white; font-weight: bold; scroll-margin-top: 10px;">
                <span style="flex: 1; font-size: 16px;">${label}</span>
                <div style="display: flex; gap: 5px;">
                    <button onclick="seekToMarker(${marker.time}, '${marker.type}')" style="background: #4CAF50; border: none; padding: 5px 10px; border-radius: 5px; color: white; cursor: pointer; font-size: 14px;">▶️</button>
                    <button onclick="removeMarker(${marker.id})" style="background: #f44336; border: none; padding: 5px 10px; border-radius: 5px; color: white; cursor: pointer; font-size: 14px;">❌</button>
                </div>
            </div>
        `;
    }).join('');
    
    // Bản AUTO - hiển thị đầy đủ TẤT CẢ sự kiện, CÓ chức năng tự động
    if (listContentAuto) {
        listContentAuto.innerHTML = htmlContentFull;
    }
    
    // Bản dưới (DANH SÁCH BÌNH THƯỜNG) - hiển thị TẤT CẢ sự kiện, CHỈ TỰ CHỌN (không tự động)
    if (listContent) {
        listContent.innerHTML = htmlContentFull || '<div style="color: #999; text-align: center; padding: 10px;">Chưa có sự kiện</div>';
    }
    if (listContentBottom) {
        listContentBottom.innerHTML = htmlContentFull || '<div style="color: #999; text-align: center; padding: 10px;">Chưa có sự kiện</div>';
    }
    
    // Thêm event listeners cho việc cuộn thủ công
    setupMarkerListScrollListeners();
}

// Hàm tự động cuộn đến sự kiện SẮP TỚI (đặc biệt là Công Bố)
function scrollToCurrentMarker(currentTime) {
    if (!autoScrollEnabled || !isAutoMode) return;
    
    if (timelineMarkers.length === 0) return;
    
    // Tìm sự kiện sắp tới trong vòng 10 giây tới (ưu tiên "Công Bố")
    let targetMarker = null;
    
    // Tìm tất cả sự kiện sắp tới trong 10 giây
    const upcomingMarkers = timelineMarkers.filter(m => 
        m.time > currentTime && m.time <= currentTime + 10
    ).sort((a, b) => a.time - b.time);
    
    if (upcomingMarkers.length > 0) {
        // Ưu tiên sự kiện "Công Bố" nếu có
        const announceMarker = upcomingMarkers.find(m => m.type === 'announce');
        targetMarker = announceMarker || upcomingMarkers[0];
    } else {
        // Nếu không có sự kiện trong 10s tới, tìm sự kiện sắp tới gần nhất
        const futureMarkers = timelineMarkers.filter(m => m.time > currentTime).sort((a, b) => a.time - b.time);
        if (futureMarkers.length > 0) {
            targetMarker = futureMarkers[0];
        } else {
            // Nếu không có sự kiện sắp tới, hiển thị sự kiện cuối cùng
            targetMarker = timelineMarkers[timelineMarkers.length - 1];
        }
    }
    
    if (!targetMarker || lastScrolledMarkerId === targetMarker.id) return;
    
    // CHỈ cuộn phần AUTO (phần trên), KHÔNG cuộn phần dưới (danh sách bình thường)
    const containers = [
        'markerListContentAuto'  // CHỈ cuộn danh sách AUTO
    ];
    
    containers.forEach(containerId => {
        const container = document.getElementById(containerId);
        if (!container) return;
        
        // Sử dụng attribute selector thay vì ID selector để tránh lỗi với dấu chấm trong ID
        const markerElement = container.querySelector(`[data-marker-id="${targetMarker.id}"]`);
        if (markerElement) {
            const containerParent = container.parentElement;
            if (containerParent) {
                markerElement.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center'
                });
                lastScrolledMarkerId = targetMarker.id;
                const eventNames = { 'open': 'Mở Cửa', 'close': 'Ngừng Cửa', 'announce': 'Công Bố' };
                const timeUntil = Math.ceil(targetMarker.time - currentTime);
                console.log(`📜 Auto scroll PHẦN AUTO: ${eventNames[targetMarker.type]} (còn ${timeUntil}s) - ${formatTime(targetMarker.time)}`);
            }
        }
    });
}

// Phát hiện cuộn thủ công và tắt auto scroll tạm thời
// CHỈ theo dõi phần AUTO, KHÔNG theo dõi phần dưới
function setupMarkerListScrollListeners() {
    const containers = [
        document.getElementById('timelineMarkersListAuto')  // CHỈ theo dõi danh sách AUTO
    ];
    
    containers.forEach(container => {
        if (!container) return;
        
        // Xóa listener cũ nếu có
        const newContainer = container.cloneNode(true);
        container.parentNode.replaceChild(newContainer, container);
        
        // Thêm listener mới
        newContainer.addEventListener('scroll', function() {
            if (!isAutoMode) return;
            
            // Tắt auto scroll khi người dùng cuộn thủ công PHẦN AUTO
            autoScrollEnabled = false;
            console.log('👆 Người dùng cuộn thủ công PHẦN AUTO - tạm tắt auto scroll');
            
            // Xóa timeout cũ
            if (autoScrollTimeout) {
                clearTimeout(autoScrollTimeout);
            }
            
            // Sau 3 giây không tương tác, bật lại auto scroll
            autoScrollTimeout = setTimeout(() => {
                autoScrollEnabled = true;
                lastScrolledMarkerId = null; // Reset để scroll lại
                console.log('⏰ 3 giây đã qua - bật lại auto scroll PHẦN AUTO');
            }, 3000);
        }, { passive: true });
    });
}

function seekToMarker(markerTime, markerType) {
    const video = document.getElementById('adminVideo');
    if (!video || !video.duration) {
        showNotification('⚠️ Vui lòng load video trước!');
        return;
    }
    
    let targetTime = markerTime;
    
    // Nếu là sự kiện "announce" (Công Bố), tua về thời điểm "close" (Ngừng Cửa) ngay trước đó
    if (markerType === 'announce') {
        const closeMarkers = timelineMarkers.filter(m => m.type === 'close' && m.time < markerTime);
        if (closeMarkers.length > 0) {
            // Lấy marker "close" gần nhất trước thời điểm announce
            const closestClose = closeMarkers.reduce((prev, curr) => 
                (markerTime - curr.time < markerTime - prev.time) ? curr : prev
            );
            targetTime = closestClose.time;
            console.log(`🎯 Tua từ Công Bố (${formatTime(markerTime)}) về Ngừng Cửa (${formatTime(targetTime)})`);
        }
    }
    
    video.currentTime = targetTime;
    
    // Nếu đang ở auto mode, reset triggered markers để các sự kiện có thể trigger lại
    if (isAutoMode) {
        triggeredMarkers.clear(); // Reset triggered markers
    }
    
    updateTimelineProgress();
    
    // 🔄 ĐỒNG BỘ thời gian video cho Player
    syncVideoTimeToPlayers(targetTime);
    
    showNotification(`▶️ Đã tua đến ${formatTime(targetTime)}`);
    console.log(`✅ Đã tua video đến marker ${markerType} tại ${formatTime(targetTime)}`);
}

function seekToNextMarkerByResult(result, currentTime) {
    const video = document.getElementById('adminVideo');
    if (!video || !video.duration) {
        console.log('⚠️ Video chưa sẵn sàng để tua');
        return;
    }
    
    // Tìm marker announce tiếp theo có cùng kết quả
    const nextMarkers = timelineMarkers.filter(marker => {
        if (marker.type !== 'announce') return false;
        if (marker.time <= currentTime + 2) return false; // Bỏ qua marker hiện tại và marker quá gần
        
        // Kiểm tra kết quả của marker
        if (marker.dice && marker.dice.length === 3) {
            const total = marker.total || (marker.dice[0] + marker.dice[1] + marker.dice[2]);
            const markerResult = (total >= 11) ? 'Tài' : 'Xỉu';
            return markerResult === result;
        }
        
        return false;
    });
    
    // Sắp xếp theo thời gian gần nhất
    nextMarkers.sort((a, b) => a.time - b.time);
    const nextMarker = nextMarkers[0];
    
    if (nextMarker) {
        // Tìm marker "close" (Ngừng Cửa) ngay trước marker announce này
        const closeMarkers = timelineMarkers.filter(m => 
            m.type === 'close' && 
            m.time < nextMarker.time &&
            m.time > currentTime
        );
        
        let targetTime = nextMarker.time - 5; // Mặc định tua về 5s trước announce
        
        if (closeMarkers.length > 0) {
            // Tìm marker close gần nhất
            closeMarkers.sort((a, b) => Math.abs(nextMarker.time - a.time) - Math.abs(nextMarker.time - b.time));
            const closestClose = closeMarkers[0];
            targetTime = closestClose.time;
            console.log(`🎯 AUTO: ${result} → Tua đến Ngừng Cửa tại ${formatTime(targetTime)}`);
        } else {
            console.log(`🎯 AUTO: ${result} → Tua đến 5s trước marker tại ${formatTime(targetTime)}`);
        }
        
        // Đảm bảo targetTime không quá nhỏ
        targetTime = Math.max(0, targetTime);
        
        // Sử dụng requestAnimationFrame để smooth seek
        requestAnimationFrame(() => {
            video.currentTime = targetTime;
            
            // Reset auto mode để đồng bộ lại
            if (isAutoMode) {
                autoModeVideoOffset = targetTime;
                autoModeStartTime = Date.now();
                triggeredMarkers.clear();
            }
            
            updateTimelineProgress();
            
            // 🔄 ĐỒNG BỘ thời gian video cho Player
            syncVideoTimeToPlayers(targetTime);
        });
        
        showNotification(`🎯 Tua đến ${result} tiếp theo (${formatTime(nextMarker.time)})`, 3000);
        console.log(`✅ Đã tua video đến marker ${result} tại ${formatTime(nextMarker.time)}`);
    } else {
        console.log(`⚠️ Không tìm thấy marker ${result} tiếp theo, tiếp tục phát bình thường`);
    }
}

function removeMarker(markerId) {
    timelineMarkers = timelineMarkers.filter(m => m.id !== markerId);
    renderTimelineMarkers();
    renderMarkersList();
    saveTimelineToLocalStorage(); // Auto-save sau khi xóa
    showNotification('🗑️ Đã xóa sự kiện');
}

function clearTimeline() {
    if (timelineMarkers.length === 0) {
        showNotification('⚠️ Timeline đã trống');
        return;
    }
    
    if (confirm('Bạn có chắc muốn xóa tất cả sự kiện?')) {
        timelineMarkers = [];
        currentTimelineId = null;
        renderTimelineMarkers();
        renderMarkersList();
        saveTimelineToLocalStorage(); // Auto-save
        showNotification('🗑️ Đã xóa tất cả sự kiện');
    }
}

// Tự động chọn ngẫu nhiên MỘT sự kiện Công Bố XỈU và thêm Ngưng Cửa
function autoAddXiuEvents() {
    // Lưu lựa chọn của admin là XỈU
    adminSelectedResult = 'Xỉu';
    hapticFeedback(30);
    console.log('🎲 Admin đã chọn: XỈU');
    showNotification('✅ Đã chọn XỈU - Kết quả sẽ theo lệnh này!');
    
    // Tìm tất cả các cặp (Ngưng Cửa → Công Bố) có kết quả XỈU (3-10)
    const validPairs = [];
    
    // Sắp xếp timeline theo thời gian
    const sortedMarkers = [...timelineMarkers].sort((a, b) => a.time - b.time);
    
    // Tìm tất cả cặp close → announce
    for (let i = 0; i < sortedMarkers.length; i++) {
        const marker = sortedMarkers[i];
        
        if (marker.type === 'close') {
            // Tìm sự kiện announce tiếp theo sau close này
            for (let j = i + 1; j < sortedMarkers.length; j++) {
                const nextMarker = sortedMarkers[j];
                
                if (nextMarker.type === 'announce' && nextMarker.total) {
                    // Kiểm tra xem announce này có phải XỈU không (3-10)
                    if (nextMarker.total >= 3 && nextMarker.total <= 10) {
                        validPairs.push({
                            close: marker,
                            announce: nextMarker
                        });
                    }
                    break; // Chỉ lấy announce đầu tiên sau close
                }
            }
        }
    }
    
    if (validPairs.length === 0) {
        showNotification('⚠️ Không tìm thấy cặp sự kiện XỈU (Ngưng Cửa → Công Bố) nào!');
        return;
    }
    
    // LỌC RA các cặp THÔNG MINH - Tránh số có nhiều tiền cược
    let smartPairs = [...validPairs];
    
    if (window.avoidNumbers && window.avoidNumbers.length > 0) {
        const avoidNumbersList = window.avoidNumbers.map(n => n.number);
        const filteredPairs = smartPairs.filter(pair => !avoidNumbersList.includes(pair.announce.total));
        
        if (filteredPairs.length > 0) {
            smartPairs = filteredPairs;
            console.log(`🧠 THÔNG MINH: Đã lọc bỏ ${validPairs.length - smartPairs.length} sự kiện có số bị cược nhiều`);
        } else {
            console.log(`⚠️ Tất cả sự kiện đều bị cược nhiều - chọn số ít nhất`);
            // Chọn số có ít tiền cược nhất
            smartPairs.sort((a, b) => {
                const amountA = window.avoidNumbers.find(n => n.number === a.announce.total)?.amount || 0;
                const amountB = window.avoidNumbers.find(n => n.number === b.announce.total)?.amount || 0;
                return amountA - amountB;
            });
            smartPairs = [smartPairs[0]]; // Chỉ giữ lại số có ít tiền cược nhất
        }
    }
    
    // Chọn ngẫu nhiên 1 cặp từ danh sách đã lọc
    const randomIndex = Math.floor(Math.random() * smartPairs.length);
    const selectedPair = smartPairs[randomIndex];
    
    const closeTime = selectedPair.close.time;
    const announceTime = selectedPair.announce.time;
    const total = selectedPair.announce.total;
    
    // TUA VIDEO đến thời điểm Ngưng Cửa - MƯỢT MÀ KHÔNG BỊ NHẢY
    const videoEl = document.getElementById('adminVideo');
    const videoPreview = document.getElementById('adminVideoPreview');
    
    if (videoEl && videoPreview) {
        // Sử dụng requestAnimationFrame để tua mượt mà
        requestAnimationFrame(() => {
            videoEl.currentTime = closeTime;
            videoPreview.currentTime = closeTime;
            
            // Cập nhật timeline progress
            if (typeof updateTimelineProgress === 'function') {
                updateTimelineProgress();
            }
            
            // Reset auto mode nếu đang bật
            if (isAutoMode) {
                autoModeVideoOffset = closeTime;
                autoModeStartTime = Date.now();
                triggeredMarkers.clear();
            }
        });
        
        showNotification(`✅ XỈU: Tua đến ${formatTime(closeTime)} Ngưng Cửa → ${formatTime(announceTime)} Công Bố (${total})`, 3000);
        console.log(`✅ XỈU: Chọn 1 cặp duy nhất - Tua đến ${formatTime(closeTime)} Ngưng Cửa → ${formatTime(announceTime)} Công Bố (${total})`);
    } else {
        showNotification(`⚠️ Video chưa sẵn sàng!`);
    }
}

// Tự động chọn ngẫu nhiên MỘT sự kiện Công Bố TÀI và thêm Ngưng Cửa
function autoAddTaiEvents() {
    // Lưu lựa chọn của admin là TÀI
    adminSelectedResult = 'Tài';
    hapticFeedback(30);
    console.log('🎲 Admin đã chọn: TÀI');
    showNotification('✅ Đã chọn TÀI - Kết quả sẽ theo lệnh này!');
    
    // Tìm tất cả các cặp (Ngưng Cửa → Công Bố) có kết quả TÀI (11-18)
    const validPairs = [];
    
    // Sắp xếp timeline theo thời gian
    const sortedMarkers = [...timelineMarkers].sort((a, b) => a.time - b.time);
    
    // Tìm tất cả cặp close → announce
    for (let i = 0; i < sortedMarkers.length; i++) {
        const marker = sortedMarkers[i];
        
        if (marker.type === 'close') {
            // Tìm sự kiện announce tiếp theo sau close này
            for (let j = i + 1; j < sortedMarkers.length; j++) {
                const nextMarker = sortedMarkers[j];
                
                if (nextMarker.type === 'announce' && nextMarker.total) {
                    // Kiểm tra xem announce này có phải TÀI không (11-18)
                    if (nextMarker.total >= 11 && nextMarker.total <= 18) {
                        validPairs.push({
                            close: marker,
                            announce: nextMarker
                        });
                    }
                    break; // Chỉ lấy announce đầu tiên sau close
                }
            }
        }
    }
    
    if (validPairs.length === 0) {
        showNotification('⚠️ Không tìm thấy cặp sự kiện TÀI (Ngưng Cửa → Công Bố) nào!');
        return;
    }
    
    // LỌC RA các cặp THÔNG MINH - Tránh số có nhiều tiền cược
    let smartPairs = [...validPairs];
    
    if (window.avoidNumbers && window.avoidNumbers.length > 0) {
        const avoidNumbersList = window.avoidNumbers.map(n => n.number);
        const filteredPairs = smartPairs.filter(pair => !avoidNumbersList.includes(pair.announce.total));
        
        if (filteredPairs.length > 0) {
            smartPairs = filteredPairs;
            console.log(`🧠 THÔNG MINH: Đã lọc bỏ ${validPairs.length - smartPairs.length} sự kiện có số bị cược nhiều`);
        } else {
            console.log(`⚠️ Tất cả sự kiện đều bị cược nhiều - chọn số ít nhất`);
            // Chọn số có ít tiền cược nhất
            smartPairs.sort((a, b) => {
                const amountA = window.avoidNumbers.find(n => n.number === a.announce.total)?.amount || 0;
                const amountB = window.avoidNumbers.find(n => n.number === b.announce.total)?.amount || 0;
                return amountA - amountB;
            });
            smartPairs = [smartPairs[0]]; // Chỉ giữ lại số có ít tiền cược nhất
        }
    }
    
    // Chọn ngẫu nhiên 1 cặp từ danh sách đã lọc
    const randomIndex = Math.floor(Math.random() * smartPairs.length);
    const selectedPair = smartPairs[randomIndex];
    
    const closeTime = selectedPair.close.time;
    const announceTime = selectedPair.announce.time;
    const total = selectedPair.announce.total;
    
    // TUA VIDEO đến thời điểm Ngưng Cửa - MƯỢT MÀ KHÔNG BỊ NHẢY
    const videoEl = document.getElementById('adminVideo');
    const videoPreview = document.getElementById('adminVideoPreview');
    
    if (videoEl && videoPreview) {
        // Sử dụng requestAnimationFrame để tua mượt mà
        requestAnimationFrame(() => {
            videoEl.currentTime = closeTime;
            videoPreview.currentTime = closeTime;
            
            // Cập nhật timeline progress
            if (typeof updateTimelineProgress === 'function') {
                updateTimelineProgress();
            }
            
            // Reset auto mode nếu đang bật
            if (isAutoMode) {
                autoModeVideoOffset = closeTime;
                autoModeStartTime = Date.now();
                triggeredMarkers.clear();
            }
        });
        
        showNotification(`✅ TÀI: Tua đến ${formatTime(closeTime)} Ngưng Cửa → ${formatTime(announceTime)} Công Bố (${total})`, 3000);
        console.log(`✅ TÀI: Chọn 1 cặp duy nhất - Tua đến ${formatTime(closeTime)} Ngưng Cửa → ${formatTime(announceTime)} Công Bố (${total})`);
    } else {
        showNotification(`⚠️ Video chưa sẵn sàng!`);
    }
}

// Biến để debounce auto-save
let autoSaveTimeout = null;

// Tự động lưu timeline vào localStorage
function saveTimelineToLocalStorage() {
    try {
        const timelineData = {
            markers: timelineMarkers,
            id: currentTimelineId,
            savedAt: new Date().toISOString()
        };
        localStorage.setItem('currentTimeline', JSON.stringify(timelineData));
        console.log('💾 Auto-saved timeline to localStorage:', timelineMarkers.length, 'markers');
    } catch (error) {
        console.error('Lỗi khi auto-save timeline:', error);
    }
}

// Tự động lưu timeline vào DATABASE (debounced - sau 2 giây không có thay đổi)
function autoSaveToDatabase() {
    // Hủy timeout cũ nếu có
    if (autoSaveTimeout) {
        clearTimeout(autoSaveTimeout);
    }
    
    // Đặt timeout mới - lưu sau 2 giây
    autoSaveTimeout = setTimeout(async () => {
        if (!currentVideoName) {
            console.log('⚠️ Chưa có video, không thể auto-save');
            return;
        }
        
        if (timelineMarkers.length === 0) {
            console.log('⚠️ Chưa có sự kiện, không cần auto-save');
            return;
        }
        
        console.log('💾 Đang tự động lưu timeline vào database...');
        
        const video = document.getElementById('adminVideo');
        const duration = video ? video.duration : 0;
        
        const segment = {
            name: `Timeline ${new Date().toLocaleTimeString('vi-VN')} ${new Date().toLocaleDateString('vi-VN')}`,
            videoName: currentVideoName,
            duration: duration,
            markers: timelineMarkers.map(m => {
                const marker = {
                    time: m.time,
                    type: m.type,
                    id: m.id
                };
                if (m.dice) {
                    marker.dice = m.dice;
                    marker.total = m.total;
                }
                return marker;
            }),
            createdAt: new Date().toISOString(),
            isTemplate: false
        };
        
        try {
            const response = await authFetch('/api/save-timeline', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(segment)
            });
            
            const result = await response.json();
            if (result.success) {
                currentTimelineId = result.segment.id;
                console.log(`✅ Đã tự động lưu timeline: ${timelineMarkers.length} sự kiện`);
                // Không hiện thông báo để tránh làm phiền người dùng
            } else {
                console.error('❌ Lỗi auto-save:', result.message);
            }
        } catch (error) {
            console.error('❌ Lỗi khi auto-save timeline:', error);
        }
    }, 2000); // Chờ 2 giây sau thao tác cuối cùng
}

// Tự động restore timeline từ localStorage
function restoreTimelineFromLocalStorage() {
    try {
        const saved = localStorage.getItem('currentTimeline');
        if (saved) {
            const timelineData = JSON.parse(saved);
            timelineMarkers = timelineData.markers || [];
            currentTimelineId = timelineData.id || null;
            
            renderTimelineMarkers();
            renderMarkersList();
            
            console.log('✅ Restored timeline from localStorage:', timelineMarkers.length, 'markers');
            if (timelineMarkers.length > 0) {
                showNotification(`✅ Đã khôi phục ${timelineMarkers.length} sự kiện từ lần trước!`);
                
                // Tự động scroll đến danh sách sự kiện khi khôi phục
                setTimeout(() => {
                    const markersList = document.getElementById('timelineMarkersList');
                    if (markersList) {
                        markersList.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                }, 500);
            }
        }
    } catch (error) {
        console.error('Lỗi khi restore timeline:', error);
    }
}

function toggleAutoMode() {
    if (timelineMarkers.length === 0) {
        showNotification('⚠️ Vui lòng tạo timeline trước khi bật Auto Mode!');
        return;
    }
    
    const btn = document.getElementById('autoModeBtn');
    const infoPanel = document.getElementById('autoModeInfo');
    
    if (isAutoMode) {
        // Tắt Auto Mode
        isAutoMode = false;
        if (autoModeInterval) {
            clearInterval(autoModeInterval);
            autoModeInterval = null;
        }
        triggeredMarkers.clear();
        
        // Reset auto scroll
        autoScrollEnabled = true;
        lastScrolledMarkerId = null;
        if (autoScrollTimeout) {
            clearTimeout(autoScrollTimeout);
            autoScrollTimeout = null;
        }
        
        btn.style.background = '#FF9800';
        btn.style.border = '2px solid transparent';
        btn.textContent = '🤖 AUTO';
        infoPanel.style.display = 'none';
        
        // Đổi label về "Thời Gian Video"
        const timelineModeLabel = document.getElementById('timelineModeLabel');
        if (timelineModeLabel) {
            timelineModeLabel.textContent = '⏱️ Thời Gian Video';
        }
        
        // Reset AUTO MODE dice display
        clearAutoModeDiceDisplay();
        
        showNotification('⏸️ Đã TẮT Auto Mode');
        console.log('⏸️ Auto Mode đã tắt');
    } else {
        // Bật Auto Mode
        const video = document.getElementById('adminVideo');
        
        if (!video || !video.duration) {
            showNotification('⚠️ Vui lòng phát video trước khi bật Auto Mode!');
            return;
        }
        
        isAutoMode = true;
        triggeredMarkers.clear();
        
        // Bật lại auto scroll khi bật auto mode
        autoScrollEnabled = true;
        lastScrolledMarkerId = null;
        if (autoScrollTimeout) {
            clearTimeout(autoScrollTimeout);
            autoScrollTimeout = null;
        }
        
        btn.style.background = '#4CAF50';
        btn.style.border = '2px solid #fff';
        btn.textContent = '⏸️ STOP AUTO';
        infoPanel.style.display = 'block';
        
        // Đổi label thành "Thời Gian Auto"
        const timelineModeLabel = document.getElementById('timelineModeLabel');
        if (timelineModeLabel) {
            timelineModeLabel.textContent = '⏱️ Thời Gian Auto';
        }
        
        // Tự động phát video khi bật Auto Mode (giữ nguyên vị trí hiện tại)
        if (video.paused) {
            isManuallyPaused = false;
            video.play().then(() => {
                console.log('✅ Video đã tự động phát với Auto Mode');
            }).catch(err => {
                console.error('❌ Lỗi phát video:', err);
            });
        }
        
        // Bắt đầu interval để kiểm tra timeline - CHẠY THEO THỜI GIAN VIDEO THỰC TẾ
        autoModeInterval = setInterval(() => {
            // LẤY THỜI GIAN TRỰC TIẾP TỪ VIDEO - KHÔNG tính toán riêng
            const currentTime = video.currentTime || 0;
            
            // Cập nhật hiển thị thời gian Auto
            const mins = Math.floor(currentTime / 60);
            const secs = Math.floor(currentTime % 60);
            document.getElementById('autoModeTime').textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
            
            // Tìm sự kiện tiếp theo
            const upcomingEvents = timelineMarkers
                .filter(m => m.time > currentTime)
                .sort((a, b) => a.time - b.time);
            
            if (upcomingEvents.length > 0) {
                const next = upcomingEvents[0];
                const nextTime = Math.floor(next.time - currentTime);
                const eventName = next.type === 'open' ? 'Mở Cửa' : next.type === 'close' ? 'Ngừng Cửa' : 'Công Bố';
                document.getElementById('nextAutoEvent').textContent = `${eventName} (${nextTime}s)`;
            } else {
                document.getElementById('nextAutoEvent').textContent = 'Không còn';
            }
            
            // Tự động cuộn đến sự kiện hiện tại
            scrollToCurrentMarker(currentTime);
            
            // Kiểm tra và trigger các markers (sai số ±0.5 giây)
            timelineMarkers.forEach(marker => {
                const markerKey = `${marker.id}-${marker.time}`;
                
                if (triggeredMarkers.has(markerKey)) return;
                
                if (Math.abs(currentTime - marker.time) <= 0.5) {
                    triggeredMarkers.add(markerKey);
                    executeMarkerAction(marker);
                }
            });
        }, 100); // Kiểm tra mỗi 100ms để chính xác hơn
        
        showNotification('▶️ Đã BẬT Auto Mode - Chạy theo thời gian video!');
        console.log('▶️ Auto Mode đã bật - Timeline:', timelineMarkers.length, 'sự kiện');
    }
}

async function saveTimeline() {
    if (timelineMarkers.length === 0) {
        showNotification('⚠️ Chưa có sự kiện nào để lưu!');
        return;
    }
    
    if (!currentVideoName) {
        showNotification('⚠️ Vui lòng chọn video trước khi lưu timeline!');
        return;
    }
    
    const timelineName = prompt(`Nhập tên Timeline cho video "${currentVideoName}":`, `Timeline ${new Date().toLocaleString('vi-VN')}`);
    if (!timelineName) return;
    
    const video = document.getElementById('adminVideo');
    const duration = video ? video.duration : 0;
    
    const segment = {
        name: timelineName,
        videoName: currentVideoName,
        duration: duration,
        markers: timelineMarkers.map(m => {
            const marker = {
                time: m.time,
                type: m.type
            };
            if (m.dice) {
                marker.dice = m.dice;
                marker.total = m.total;
            }
            return marker;
        }),
        createdAt: new Date().toISOString(),
        isTemplate: false
    };
    
    try {
        const response = await authFetch('/api/save-timeline', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(segment)
        });
        
        const result = await response.json();
        if (result.success) {
            currentTimelineId = result.segment.id;
            showNotification(`✅ Đã lưu timeline cho "${currentVideoName}"!`);
            console.log('💾 Timeline đã lưu:', result);
        } else {
            showNotification('❌ Lỗi: ' + result.message);
        }
    } catch (error) {
        console.error('Lỗi khi lưu timeline:', error);
        showNotification('❌ Không thể lưu timeline');
    }
}

async function loadTimelineForVideo(videoName) {
    if (!videoName) {
        console.log('⚠️ Không có tên video để load timeline');
        return;
    }
    
    try {
        const response = await authFetch('/api/get-timelines');
        const data = await response.json();
        
        if (!data.success) {
            console.log('❌ Không thể tải timeline');
            return;
        }
        
        const videoTimelines = (data.segments || []).filter(s => s.videoName === videoName && !s.isTemplate);
        
        if (videoTimelines.length === 0) {
            console.log(`📂 Chưa có timeline cho video "${videoName}"`);
            timelineMarkers = [];
            renderTimelineMarkers();
            renderMarkersList();
            return;
        }
        
        const latestTimeline = videoTimelines.sort((a, b) => 
            new Date(b.createdAt) - new Date(a.createdAt)
        )[0];
        
        timelineMarkers = latestTimeline.markers.map(m => ({
            ...m,
            id: Date.now() + Math.random()
        }));
        
        currentTimelineId = latestTimeline.id;
        
        renderTimelineMarkers();
        renderMarkersList();
        
        showNotification(`✅ Đã tải ${timelineMarkers.length} sự kiện cho "${videoName}"`);
        console.log(`📂 Đã load timeline cho video "${videoName}":`, timelineMarkers.length, 'sự kiện');
    } catch (error) {
        console.error('Lỗi khi load timeline cho video:', error);
    }
}

async function openVideoTimelineManager() {
    if (!currentVideoName) {
        showNotification('⚠️ Vui lòng chọn video trước!');
        return;
    }
    
    document.getElementById('videoTimelineManagerModal').style.display = 'flex';
    await loadVideoTimelines();
}

function closeVideoTimelineManager() {
    document.getElementById('videoTimelineManagerModal').style.display = 'none';
}

async function loadVideoTimelines() {
    if (!currentVideoName) return;
    
    try {
        const response = await authFetch('/api/get-timelines');
        const data = await response.json();
        
        const timelineList = document.getElementById('videoTimelineList');
        if (!timelineList) {
            console.error('❌ Không tìm thấy element videoTimelineList');
            return;
        }
        
        // Lấy tất cả kịch bản, bao gồm cả iCloud
        const allSegments = data.segments || [];
        
        const videoTimelines = allSegments.filter(s => {
            // Hiển thị nếu đúng tên video HOẶC nếu là sự kiện iCloud
            const isMatch = s.videoName === currentVideoName;
            const isICloud = s.isICloudEvent === true || 
                             (s.name && (s.name.includes('1111') || s.name.includes('2222') || s.name.includes('3333')));
            return (isMatch || isICloud) && !s.isTemplate;
        });
        
        if (!data.success || videoTimelines.length === 0) {
            timelineList.innerHTML = `
                <div style="text-align: center; padding: 40px; color: #888;">
                    <div style="font-size: 48px; margin-bottom: 10px;">📂</div>
                    <div style="font-size: 14px;">Chưa có sự kiện nào cho video này</div>
                    <div style="font-size: 12px; margin-top: 5px; color: #4CAF50; font-weight: bold;">Video: ${currentVideoName}</div>
                </div>
            `;
            return;
        }
        
        // Sắp xếp: iCloud lên đầu, sau đó đến kịch bản mới nhất
        const sortedTimelines = videoTimelines.sort((a, b) => {
            const aIsICloud = a.isICloudEvent || (a.name && (a.name.includes('1111') || a.name.includes('2222') || a.name.includes('3333')));
            const bIsICloud = b.isICloudEvent || (b.name && (b.name.includes('1111') || b.name.includes('2222') || b.name.includes('3333')));
            if (aIsICloud && !bIsICloud) return -1;
            if (!aIsICloud && bIsICloud) return 1;
            return new Date(b.createdAt) - new Date(a.createdAt);
        });
        
        timelineList.innerHTML = sortedTimelines.map((timeline, index) => {
            const markerCount = timeline.markers ? timeline.markers.length : 0;
            const announceCount = timeline.markers ? timeline.markers.filter(m => m.type === 'announce').length : 0;
            const createdDate = new Date(timeline.createdAt).toLocaleString('vi-VN');
            const isCurrentTimeline = timeline.id === currentTimelineId;
            const isICloud = timeline.isICloudEvent || (timeline.name && (timeline.name.includes('1111') || timeline.name.includes('2222') || timeline.name.includes('3333')));
            
            return `
                <div style="background: ${isCurrentTimeline ? 'rgba(76, 175, 80, 0.2)' : 'rgba(255,255,255,0.05)'}; padding: 15px; border-radius: 8px; margin-bottom: 10px; border: 2px solid ${isCurrentTimeline ? '#4CAF50' : isICloud ? '#FFD700' : 'rgba(33, 150, 243, 0.3)'};">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
                        <div style="flex: 1;">
                            <div style="color: ${isICloud ? '#FFD700' : '#2196F3'}; font-size: 16px; font-weight: bold; margin-bottom: 5px;">
                                ${isCurrentTimeline ? '✅ ' : isICloud ? '🌟 ' : '📋 '}${timeline.name}
                            </div>
                            <div style="color: #888; font-size: 12px;">
                                ${isICloud ? '🏆 SỰ KIỆN VĨNH VIỄN' : `📅 ${createdDate}`}
                            </div>
                            <div style="color: #888; font-size: 12px; margin-top: 3px;">
                                🎯 ${markerCount} sự kiện | 📢 ${announceCount} công bố
                            </div>
                        </div>
                    </div>
                    <div style="display: grid; grid-template-columns: ${isICloud ? '1fr' : '1fr 1fr'}; gap: 8px;">
                        <button onclick="applyVideoTimeline('${timeline.id}')" style="background: #4CAF50; padding: 10px; border: none; border-radius: 6px; color: white; cursor: pointer; font-size: 13px; font-weight: bold;">
                            ${isCurrentTimeline ? '🔄 Tải Lại' : '✅ Áp Dụng'}
                        </button>
                        ${!isICloud ? `
                        <button onclick="deleteVideoTimeline('${timeline.id}')" style="background: #f44336; padding: 10px; border: none; border-radius: 6px; color: white; cursor: pointer; font-size: 13px; font-weight: bold;">
                            🗑️ Xóa
                        </button>
                        ` : ''}
                    </div>
                </div>
            `;
        }).join('');
        
        console.log(`📂 Đã load ${videoTimelines.length} timeline (bao gồm ${videoTimelines.filter(t => t.isICloudEvent).length} iCloud)`);
    } catch (error) {
        console.error('Lỗi khi load video timelines:', error);
        showNotification('❌ Không thể tải danh sách timeline');
    }
}

async function applyVideoTimeline(timelineId) {
    try {
        const response = await authFetch('/api/get-timelines');
        const data = await response.json();
        
        if (!data.success) {
            showNotification('❌ Không thể tải timeline');
            return;
        }
        
        const timeline = data.segments.find(s => s.id === timelineId);
        if (!timeline) {
            showNotification('❌ Không tìm thấy timeline');
            return;
        }
        
        timelineMarkers = [];
        triggeredMarkers.clear();
        
        timelineMarkers = timeline.markers.map(m => ({
            ...m,
            id: Date.now() + Math.random()
        }));
        
        currentTimelineId = timeline.id;
        
        renderTimelineMarkers();
        renderMarkersList();
        
        closeVideoTimelineManager();
        
        // KHÔNG tự động cuộn xuống - giữ màn hình ở vị trí điều khiển
        setTimeout(() => {
            const markersList = document.getElementById('timelineMarkersList');
            if (markersList) {
                // Chỉ highlight mà KHÔNG cuộn xuống
                markersList.style.border = '3px solid #ffd700';
                markersList.style.boxShadow = '0 0 20px rgba(255, 215, 0, 0.8)';
                setTimeout(() => {
                    markersList.style.border = '';
                    markersList.style.boxShadow = '';
                }, 2000);
            }
        }, 300);
        
        showNotification(`✅ Đã áp dụng "${timeline.name}" với ${timelineMarkers.length} sự kiện!`);
        console.log(`📂 Đã áp dụng timeline:`, timeline.name);
    } catch (error) {
        console.error('Lỗi khi áp dụng timeline:', error);
        showNotification('❌ Không thể áp dụng timeline');
    }
}

async function deleteVideoTimeline(timelineId) {
    if (!confirm('Bạn có chắc muốn xóa timeline này?')) {
        return;
    }
    
    try {
        const response = await authFetch('/api/delete-timeline', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: timelineId })
        });
        
        const data = await response.json();
        if (data.success) {
            showNotification('✅ Đã xóa timeline');
            await loadVideoTimelines();
            
            if (timelineId === currentTimelineId) {
                timelineMarkers = [];
                currentTimelineId = null;
                renderTimelineMarkers();
                renderMarkersList();
            }
        } else {
            showNotification('❌ Lỗi: ' + (data.message || 'Không thể xóa'));
        }
    } catch (error) {
        console.error('Lỗi khi xóa timeline:', error);
        showNotification('❌ Không thể xóa timeline');
    }
}

async function importTimelineFromFile(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    if (!currentVideoName) {
        showNotification('⚠️ Vui lòng chọn video trước!');
        event.target.value = '';
        return;
    }
    
    const reader = new FileReader();
    reader.onload = async function(e) {
        try {
            const timelineData = JSON.parse(e.target.result);
            
            if (!timelineData.name || !timelineData.markers || !Array.isArray(timelineData.markers)) {
                showNotification('❌ File không đúng định dạng timeline!');
                return;
            }
            
            const response = await authFetch('/api/save-timeline', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    videoName: currentVideoName,
                    name: timelineData.name + ' (Imported)',
                    markers: timelineData.markers
                })
            });
            
            const data = await response.json();
            if (data.success) {
                showNotification(`✅ Đã import timeline "${timelineData.name}" với ${timelineData.markers.length} sự kiện!`);
                await loadVideoTimelines();
            } else {
                showNotification('❌ Lỗi: ' + (data.message || 'Không thể lưu'));
            }
        } catch (error) {
            console.error('Lỗi khi import timeline:', error);
            showNotification('❌ File không hợp lệ hoặc lỗi khi đọc file!');
        }
    };
    
    reader.onerror = function() {
        showNotification('❌ Lỗi khi đọc file!');
    };
    
    reader.readAsText(file);
    event.target.value = '';
}

function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function showNotification(message) {
    const notification = document.createElement('div');
    notification.textContent = message;
    notification.style.cssText = `
        position: fixed;
        bottom: 10px;
        left: 10px;
        background: rgba(0, 0, 0, 0.9);
        color: #fff;
        padding: 15px 25px;
        border-radius: 8px;
        z-index: 100000;
        font-size: 14px;
        font-weight: bold;
        border: 2px solid #ffd700;
        box-shadow: 0 4px 20px rgba(0,0,0,0.5);
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.transition = 'opacity 0.3s';
        notification.style.opacity = '0';
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

// Sao chép danh sách sự kiện ra văn bản
function copyTimelineText() {
    if (timelineMarkers.length === 0) {
        showNotification('⚠️ Chưa có sự kiện nào để sao chép!');
        return;
    }
    
    try {
        const timelineData = {
            version: '1.0',
            createdAt: new Date().toISOString(),
            markers: timelineMarkers
        };
        
        const textData = JSON.stringify(timelineData, null, 2);
        
        // Copy vào clipboard
        navigator.clipboard.writeText(textData).then(() => {
            showNotification(`✅ Đã sao chép ${timelineMarkers.length} sự kiện vào clipboard!`);
            console.log('📋 Đã copy timeline:', textData);
        }).catch(err => {
            // Nếu clipboard API không hoạt động, hiển thị text để copy thủ công
            const textarea = document.createElement('textarea');
            textarea.value = textData;
            textarea.style.cssText = 'position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 80%; height: 60%; z-index: 100001; background: white; color: black; padding: 20px; border-radius: 10px; font-family: monospace; font-size: 12px;';
            document.body.appendChild(textarea);
            textarea.select();
            
            const copyBtn = document.createElement('button');
            copyBtn.textContent = '✖ Đóng';
            copyBtn.style.cssText = 'position: fixed; top: calc(50% - 30% + 10px); right: calc(10% + 10px); z-index: 100002; background: #f44336; color: white; padding: 10px 20px; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;';
            copyBtn.onclick = () => {
                textarea.remove();
                copyBtn.remove();
            };
            document.body.appendChild(copyBtn);
            
            showNotification('📋 Vui lòng copy văn bản đã chọn (Ctrl+C)');
        });
    } catch (error) {
        console.error('Lỗi khi sao chép:', error);
        showNotification('❌ Không thể sao chép!');
    }
}

// Khôi phục danh sách sự kiện từ văn bản
function restoreFromText() {
    const textData = prompt('📥 Dán văn bản timeline đã sao chép vào đây:');
    
    if (!textData || textData.trim() === '') {
        return; // User cancelled hoặc không nhập gì
    }
    
    try {
        const timelineData = JSON.parse(textData);
        
        // Kiểm tra cấu trúc dữ liệu
        if (!timelineData.markers || !Array.isArray(timelineData.markers)) {
            showNotification('❌ Dữ liệu không đúng định dạng!');
            return;
        }
        
        // Hỏi xác nhận
        const confirmMsg = `Bạn có chắc muốn khôi phục ${timelineData.markers.length} sự kiện?\n\n` +
                          `⚠️ Lưu ý: Danh sách sự kiện hiện tại (${timelineMarkers.length} sự kiện) sẽ bị thay thế!`;
        
        if (!confirm(confirmMsg)) {
            return;
        }
        
        // Xóa timeline hiện tại
        timelineMarkers = [];
        triggeredMarkers.clear();
        
        // Khôi phục từ văn bản
        timelineMarkers = timelineData.markers.map(m => ({
            ...m,
            id: Date.now() + Math.random() // Tạo ID mới
        }));
        
        // Sắp xếp lại theo thời gian
        timelineMarkers.sort((a, b) => a.time - b.time);
        
        // Cập nhật UI
        renderTimelineMarkers();
        renderMarkersList();
        saveTimelineToLocalStorage(); // Lưu vào localStorage
        
        // KHÔNG tự động cuộn - giữ màn hình ở vị trí điều khiển
        // Chỉ highlight danh sách sự kiện mà không cuộn xuống
        setTimeout(() => {
            const markersList = document.getElementById('timelineMarkersList');
            if (markersList) {
                // Highlight danh sách sự kiện trong 2 giây - NHƯNG KHÔNG CUỘN
                markersList.style.border = '3px solid #ffd700';
                markersList.style.boxShadow = '0 0 20px rgba(255, 215, 0, 0.8)';
                setTimeout(() => {
                    markersList.style.border = '';
                    markersList.style.boxShadow = '';
                }, 2000);
            }
        }, 300);
        
        showNotification(`✅ Đã khôi phục ${timelineMarkers.length} sự kiện từ văn bản!`);
        console.log('✅ Đã restore timeline:', timelineMarkers);
        
    } catch (error) {
        console.error('Lỗi khi khôi phục:', error);
        showNotification('❌ Lỗi: Dữ liệu không hợp lệ! Vui lòng kiểm tra lại.');
    }
}

// Setup touch events cho dice buttons để hiệu ứng phóng lên hoạt động trên iPhone/iOS
function setupDiceTouchEvents() {
    const diceButtons = document.querySelectorAll('.dice-icon-btn');
    
    diceButtons.forEach(btn => {
        // Xóa listeners cũ nếu có
        btn.removeEventListener('touchstart', handleDiceTouchStart);
        btn.removeEventListener('touchend', handleDiceTouchEnd);
        btn.removeEventListener('touchcancel', handleDiceTouchEnd);
        
        // Thêm listeners mới
        btn.addEventListener('touchstart', handleDiceTouchStart, { passive: true });
        btn.addEventListener('touchend', handleDiceTouchEnd, { passive: true });
        btn.addEventListener('touchcancel', handleDiceTouchEnd, { passive: true });
    });
}

function handleDiceTouchStart(e) {
    this.classList.add('dice-pressed');
}

function handleDiceTouchEnd(e) {
    this.classList.remove('dice-pressed');
}

// Gọi setup khi trang load
window.addEventListener('load', () => {
    setTimeout(setupDiceTouchEvents, 1000);
});

// Setup lại khi có thay đổi DOM (modal mở, etc)
if (typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            if (mutation.addedNodes.length > 0) {
                mutation.addedNodes.forEach((node) => {
                    if (node.nodeType === 1 && node.querySelectorAll) {
                        const diceButtons = node.querySelectorAll('.dice-icon-btn');
                        if (diceButtons.length > 0) {
                            setTimeout(setupDiceTouchEvents, 50);
                        }
                        
                        // Setup cho tất cả button
                        const allButtons = node.querySelectorAll('button');
                        if (allButtons.length > 0) {
                            setTimeout(setupAllButtonTouchEvents, 50);
                        }
                    }
                });
            }
        });
    });
    
    setTimeout(() => {
        observer.observe(document.body, { childList: true, subtree: true });
    }, 2000);
}

// ========== TOUCH EVENTS CHO TẤT CẢ BUTTON ==========
function setupAllButtonTouchEvents() {
    const allButtons = document.querySelectorAll('body.admin-page button, .modal button');
    
    allButtons.forEach(button => {
        // Xóa listeners cũ nếu có
        button.removeEventListener('touchstart', handleButtonTouchStart);
        button.removeEventListener('touchend', handleButtonTouchEnd);
        button.removeEventListener('touchcancel', handleButtonTouchEnd);
        
        // Thêm listeners mới
        button.addEventListener('touchstart', handleButtonTouchStart, { passive: true });
        button.addEventListener('touchend', handleButtonTouchEnd, { passive: true });
        button.addEventListener('touchcancel', handleButtonTouchEnd, { passive: true });
    });
}

function handleButtonTouchStart(e) {
    this.classList.add('btn-pressed');
}

function handleButtonTouchEnd(e) {
    this.classList.remove('btn-pressed');
}

// Gọi setup cho button khi trang load
window.addEventListener('load', () => {
    setTimeout(setupAllButtonTouchEvents, 1000);
});

// ========== THỐNG KÊ SESSION NHÀ CÁI ==========
let houseSessionData = null;

// Cập nhật hiển thị thống kê session
function updateHouseSessionDisplay(session) {
    houseSessionData = session;
    
    const profitEl = document.getElementById('sessionProfit');
    const winRateEl = document.getElementById('sessionWinRate');
    const roundsEl = document.getElementById('sessionRounds');
    const wonEl = document.getElementById('sessionWon');
    const lostEl = document.getElementById('sessionLost');
    
    if (profitEl) {
        const profit = session.houseProfit || 0;
        profitEl.textContent = formatMoney(profit) + 'đ';
        profitEl.style.color = profit >= 0 ? '#4CAF50' : '#f44336';
    }
    
    if (winRateEl) {
        const winRate = session.totalRounds > 0 
            ? ((session.roundsWon / session.totalRounds) * 100).toFixed(1)
            : 0;
        winRateEl.textContent = winRate + '%';
        winRateEl.style.color = parseFloat(winRate) >= 50 ? '#4CAF50' : '#f44336';
    }
    
    if (roundsEl) roundsEl.textContent = session.totalRounds || 0;
    if (wonEl) wonEl.textContent = session.roundsWon || 0;
    if (lostEl) lostEl.textContent = session.roundsLost || 0;
    
    console.log(`📊 Session: ${session.totalRounds} ván | Thắng: ${session.roundsWon} | Lãi: ${formatMoney(session.houseProfit)}đ`);
}

// Tải thống kê session từ server
async function loadHouseSession() {
    try {
        const response = await fetch('/api/house-session', {
            headers: { 'Authorization': `Bearer ${sessionId}` }
        });
        const data = await response.json();
        if (data.success) {
            updateHouseSessionDisplay(data.session);
        }
    } catch (error) {
        console.error('Lỗi khi tải session:', error);
    }
}

// Reset session
async function resetHouseSession() {
    if (!confirm('Bạn có chắc muốn reset thống kê phiên? (Xóa hết số liệu)')) {
        return;
    }
    
    try {
        const response = await fetch('/api/house-session/reset', {
            method: 'POST',
            headers: { 
                'Authorization': `Bearer ${sessionId}`,
                'Content-Type': 'application/json'
            }
        });
        const data = await response.json();
        if (data.success) {
            updateHouseSessionDisplay(data.session);
            showNotification('🔄 Đã reset thống kê phiên!', 2000);
        }
    } catch (error) {
        console.error('Lỗi khi reset session:', error);
    }
}

// Lắng nghe cập nhật session từ server
socket.on('houseSessionUpdate', (session) => {
    console.log('📊 Nhận cập nhật session:', session);
    updateHouseSessionDisplay(session);
});

// ========== TỰ ĐỘNG ĐIỀU KHIỂN KẾT QUẢ ==========
function updateAutoControlValue(value) {
    autoControlIntensity = parseInt(value);
    const displayEl = document.getElementById('autoControlValue');
    const slider = document.getElementById('autoControlSlider');
    
    const labels = ['TẮT', '≥30%', '≥40%', 'THUA 100%'];
    const colors = ['#666', '#FFC107', '#FF9800', '#F44336'];
    
    if (displayEl) {
        displayEl.textContent = labels[autoControlIntensity];
        displayEl.style.background = colors[autoControlIntensity];
    }
    
    // Lưu vào localStorage
    localStorage.setItem('autoControlIntensity', autoControlIntensity);
    
    console.log(`🎯 Đã chọn chế độ điều khiển: ${labels[autoControlIntensity]}`);
    
    // Cập nhật hiển thị phân tích cược nếu có
    if (currentBetSummary && autoControlIntensity > 0) {
        updateBetSummaryDisplay(currentBetSummary);
    }
}

function updateBetSummaryDisplay(betSummary) {
    currentBetSummary = betSummary;
    
    const displayEl = document.getElementById('betSummaryDisplay');
    const totalTaiEl = document.getElementById('totalTaiAmount');
    const totalXiuEl = document.getElementById('totalXiuAmount');
    const recDisplayEl = document.getElementById('recommendationDisplay');
    const recTextEl = document.getElementById('recommendationText');
    
    if (!displayEl) return;
    
    // Hiển thị tổng tiền cược
    if (totalTaiEl) {
        totalTaiEl.textContent = formatMoney(betSummary.totalTai) + 'đ';
    }
    if (totalXiuEl) {
        totalXiuEl.textContent = formatMoney(betSummary.totalXiu) + 'đ';
    }
    
    // Hiển thị tiền cược cho các mặt giống nhau (triple1-triple6)
    for (let i = 1; i <= 6; i++) {
        const tripleAmountEl = document.getElementById(`triple${i}Amount`);
        const tripleAmount = betSummary[`totalTriple${i}`] || 0;
        
        if (tripleAmountEl) {
            if (tripleAmount > 0) {
                tripleAmountEl.textContent = formatMoney(tripleAmount);
                tripleAmountEl.style.display = 'block';
            } else {
                tripleAmountEl.style.display = 'none';
            }
        }
    }
    
    // Hiển thị đề xuất nếu có
    if (betSummary.recommendation && autoControlIntensity > 0) {
        const intensityLabels = ['', '≥30%', '≥40%', 'THUA 100%'];
        const minPercentages = [0, 30, 40, 0]; // THUA 100% = luôn luôn
        
        const shouldActivate = autoControlIntensity === 3 || 
                               parseFloat(betSummary.percentageDiff) >= minPercentages[autoControlIntensity];
        
        if (shouldActivate && recDisplayEl && recTextEl) {
            recDisplayEl.style.display = 'block';
            if (autoControlIntensity === 3) {
                recTextEl.innerHTML = `<span style="color: #f44336; font-weight: bold;">🔥 THUA 100%:</span> Công bố ${betSummary.recommendation} - Người chơi THUA TUYỆT ĐỐI`;
            } else {
                recTextEl.textContent = `Công bố ${betSummary.recommendation} (Cho ${betSummary.loseSide} thua ${betSummary.percentageDiff}%)`;
            }
        } else if (recDisplayEl) {
            recDisplayEl.style.display = 'none';
        }
        
        displayEl.style.display = 'block';
    } else {
        displayEl.style.display = betSummary.totalBets > 0 ? 'block' : 'none';
        if (recDisplayEl) recDisplayEl.style.display = 'none';
    }
}

// Lắng nghe sự kiện betSummary từ server
socket.on('betSummary', (data) => {
    console.log('📊 Nhận được phân tích cược:', data);
    updateBetSummaryDisplay(data);
    
    // ✅ CHỈ TỰ ĐỘNG CHỌN KẾT QUẢ KHI ĐÃ NGƯNG CỬA (isBettingOpen = false)
    // KHÔNG TỰ ĐỘNG CHỌN KHI ĐANG MỞ CỬA (để có thời gian cho người chơi đặt cược)
    if (!isBettingOpen && autoControlIntensity > 0 && data.recommendation && !isResultLocked) {
        const intensityLabels = ['', '≥30%', '≥40%', 'THUA 100%'];
        const minPercentages = [0, 30, 40, 0];
        
        // Chế độ THUA 100%: LUÔN kích hoạt, kể cả chỉ có 1 người đặt 1 bên
        const shouldActivate = autoControlIntensity === 3 || 
                               parseFloat(data.percentageDiff) >= minPercentages[autoControlIntensity];
        
        if (shouldActivate) {
            const modeText = autoControlIntensity === 3 ? '🔥 NGƯỜI CHƠI THUA TUYỆT ĐỐI' : `Cho ${data.loseSide} thua`;
            console.log(`🎯 TỰ ĐỘNG CHỌN KẾT QUẢ (SAU KHI NGƯNG CỬA): ${data.recommendation} (${intensityLabels[autoControlIntensity]})`);
            console.log(`📊 ${modeText}`);
            hapticFeedback(50);
            
            // TỰ ĐỘNG CHỌN KẾT QUẢ cho người chơi thua
            selectAdminResult(data.recommendation);
        } else {
            console.log(`📊 Chưa đủ điều kiện tự động chọn (chênh lệch ${data.percentageDiff}%)`);
        }
    } else if (isBettingOpen && autoControlIntensity > 0 && data.recommendation) {
        // Khi đang MỞ CỬA, chỉ HIGHLIGHT nút để admin biết xu hướng
        console.log(`💡 Đang mở cửa - Chỉ highlight ${data.recommendation} (chưa tự động chọn)`);
        highlightRecommendedButton(data.recommendation);
    }
});

function highlightRecommendedButton(recommendation) {
    // Tìm nút Tài hoặc Xỉu và highlight
    const taiBtn = document.getElementById('taiBtn');
    const xiuBtn = document.getElementById('xiuBtn');
    
    // Xóa highlight cũ
    if (taiBtn) taiBtn.style.boxShadow = '';
    if (xiuBtn) xiuBtn.style.boxShadow = '';
    
    // Thêm highlight mới
    if (recommendation === 'Tài' && taiBtn) {
        taiBtn.style.boxShadow = '0 0 20px 5px #4CAF50, 0 0 30px 10px rgba(76,175,80,0.5)';
        taiBtn.style.animation = 'pulse 1s infinite';
    } else if (recommendation === 'Xỉu' && xiuBtn) {
        xiuBtn.style.boxShadow = '0 0 20px 5px #4CAF50, 0 0 30px 10px rgba(76,175,80,0.5)';
        xiuBtn.style.animation = 'pulse 1s infinite';
    }
    
    // Tự động xóa highlight sau 10 giây
    setTimeout(() => {
        if (taiBtn) {
            taiBtn.style.boxShadow = '';
            taiBtn.style.animation = '';
        }
        if (xiuBtn) {
            xiuBtn.style.boxShadow = '';
            xiuBtn.style.animation = '';
        }
    }, 10000);
}

// Khôi phục giá trị slider khi load trang
window.addEventListener('load', () => {
    const saved = localStorage.getItem('autoControlIntensity');
    if (saved !== null) {
        const slider = document.getElementById('autoControlSlider');
        if (slider) {
            slider.value = saved;
            updateAutoControlValue(saved);
        }
    }
});

// ====== TỰ ĐỘNG ĐIỀU KHIỂN ADMIN - CHỌN BÊN NGƯỢC LẠI ======

// Lắng nghe tổng tiền realtime khi có cược mới
socket.on('betSummaryRealtime', (data) => {
    console.log('📊 Realtime - Tổng tiền Tài/Xỉu:', data);
    updateBetSummaryDisplay(data);
    currentBetSummary = data;
});

// Hàm xử lý khi admin bấm nút Tài/Xỉu
function selectAdminResult(result) {
    // KIỂM TRA ĐÃ CHỌN CHƯA - NẾU RỒI THÌ CHẶN
    if (isResultLocked) {
        showNotification('🔒 ĐÃ CHỌN RỒI! Không thể đổi kết quả!', 2000);
        hapticFeedback(15);
        console.log('⚠️ Đã khóa - không thể chọn lại!');
        return; // DỪNG LẠI - KHÔNG CHO CHỌN NỮA
    }
    
    adminSelectedResult = result;
    
    // 🎬 GỬI LỆNH ĐỨNG HÌNH VIDEO NGAY KHI ADMIN CHỌN
    socket.emit('freezePlayerVideo', { freeze: true });
    console.log('🎬 Đã gửi lệnh đứng hình video đến tất cả player');
    
    const taiBtn = document.getElementById('adminTaiBtn');
    const xiuBtn = document.getElementById('adminXiuBtn');
    const selectedDisplay = document.getElementById('adminSelectedResult');
    const selectedText = document.getElementById('adminSelectedResultText');
    
    // Reset tất cả nút về trạng thái mặc định
    if (taiBtn) {
        taiBtn.style.border = '3px solid #666';
        taiBtn.style.boxShadow = 'none';
    }
    if (xiuBtn) {
        xiuBtn.style.border = '3px solid #666';
        xiuBtn.style.boxShadow = 'none';
    }
    
    // Làm sáng nút được chọn VÀ TỰ ĐỘNG CHỌN NGẪU NHIÊN TỪ TIMELINE
    if (result === 'Tài' && taiBtn) {
        taiBtn.style.border = '3px solid #F44336';
        taiBtn.style.boxShadow = '0 0 20px 5px #F44336, 0 0 30px 10px rgba(244,67,54,0.5)';
        // THÔNG BÁO NGAY KHI NÚT SÁNG
        showNotification(`🔴 NÚT TÀI SÁNG - Chọn ngẫu nhiên 1 sự kiện TÀI...`, 2000);
        console.log(`✅ Admin đã chọn: ${result} - Chọn ngẫu nhiên 1 sự kiện TÀI!`);
        
        // KHÓA CẢ 2 NÚT - KHÔNG CHO CHỌN LẠI
        isResultLocked = true;
        taiBtn.disabled = true;
        taiBtn.style.opacity = '0.7';
        taiBtn.style.cursor = 'not-allowed';
        if (xiuBtn) {
            xiuBtn.disabled = true;
            xiuBtn.style.opacity = '0.5';
            xiuBtn.style.cursor = 'not-allowed';
        }
        
        // GỌI HÀM CHỌN NGẪU NHIÊN SỰ KIỆN TÀI TỪ TIMELINE
        setTimeout(() => {
            autoAddTaiEvents();
        }, 300);
        
    } else if (result === 'Xỉu' && xiuBtn) {
        xiuBtn.style.border = '3px solid #2196F3';
        xiuBtn.style.boxShadow = '0 0 20px 5px #2196F3, 0 0 30px 10px rgba(33,150,243,0.5)';
        // THÔNG BÁO NGAY KHI NÚT SÁNG
        showNotification(`🔵 NÚT XỈU SÁNG - Chọn ngẫu nhiên 1 sự kiện XỈU...`, 2000);
        console.log(`✅ Admin đã chọn: ${result} - Chọn ngẫu nhiên 1 sự kiện XỈU!`);
        
        // KHÓA CẢ 2 NÚT - KHÔNG CHO CHỌN LẠI
        isResultLocked = true;
        xiuBtn.disabled = true;
        xiuBtn.style.opacity = '0.7';
        xiuBtn.style.cursor = 'not-allowed';
        if (taiBtn) {
            taiBtn.disabled = true;
            taiBtn.style.opacity = '0.5';
            taiBtn.style.cursor = 'not-allowed';
        }
        
        // GỌI HÀM CHỌN NGẪU NHIÊN SỰ KIỆN XỈU TỪ TIMELINE
        setTimeout(() => {
            autoAddXiuEvents();
        }, 300);
    }
    
    // Hiển thị đã chọn
    if (selectedDisplay && selectedText) {
        selectedDisplay.style.display = 'block';
        selectedText.textContent = result;
    }
    
    hapticFeedback(30);
}

// Tự động chọn bên ngược lại khi admin bấm ngưng cửa
function autoSelectOppositeResult() {
    // Kiểm tra có bật chế độ tự động không
    if (autoControlIntensity === 0) {
        console.log('⚠️ Chế độ tự động điều khiển đang TẮT');
        return;
    }
    
    if (!currentBetSummary || !currentBetSummary.recommendation) {
        console.log('⚠️ Không có dữ liệu cược để tự động chọn');
        return;
    }
    
    const intensityLabels = ['TẮT', '≥30%', '≥40%', 'THUA 100%'];
    const minPercentages = [0, 30, 40, 0]; // THUA 100% = luôn luôn
    
    // Kiểm tra có đủ điều kiện kích hoạt không
    // Chế độ THUA 100% (index 3): LUÔN kích hoạt, kể cả chỉ có 1 người đặt 1 bên
    const shouldActivate = autoControlIntensity === 3 || 
                           parseFloat(currentBetSummary.percentageDiff) >= minPercentages[autoControlIntensity];
    
    if (!shouldActivate) {
        console.log(`⚠️ Chênh lệch ${currentBetSummary.percentageDiff}% chưa đủ để kích hoạt (yêu cầu tối thiểu ${minPercentages[autoControlIntensity]}%)`);
        return;
    }
    
    const recommendation = currentBetSummary.recommendation;
    const modeText = autoControlIntensity === 3 ? '🔥 NGƯỜI CHƠI THUA TUYỆT ĐỐI' : `Cho ${currentBetSummary.loseSide} thua`;
    console.log(`🎯 TỰ ĐỘNG chọn bên ngược lại: ${recommendation} (${intensityLabels[autoControlIntensity]})`);
    console.log(`📊 Tài: ${currentBetSummary.totalTai.toLocaleString()}đ | Xỉu: ${currentBetSummary.totalXiu.toLocaleString()}đ`);
    console.log(`📊 ${modeText}`);
    
    // Phân tích các số có nhiều tiền cược - CẦN TRÁNH
    const avoidNumbers = [];
    if (currentBetSummary.numberBets) {
        for (let num = 3; num <= 18; num++) {
            const amount = currentBetSummary.numberBets[num] || 0;
            if (amount > 0) {
                avoidNumbers.push({ number: num, amount });
            }
        }
        // Sắp xếp theo số tiền giảm dần
        avoidNumbers.sort((a, b) => b.amount - a.amount);
    }
    
    // Phân tích các triple có nhiều tiền cược - CẦN TRÁNH
    const avoidTriples = [];
    for (let i = 1; i <= 6; i++) {
        const amount = currentBetSummary[`totalTriple${i}`] || 0;
        if (amount > 0) {
            avoidTriples.push({ triple: i, amount });
        }
    }
    avoidTriples.sort((a, b) => b.amount - a.amount);
    
    // Log thông tin để admin biết
    if (avoidNumbers.length > 0) {
        console.log(`⚠️ SỐ CẦN TRÁNH (có nhiều tiền cược):`, avoidNumbers.map(n => `${n.number}(${(n.amount/1000).toFixed(0)}k)`).join(', '));
    }
    if (avoidTriples.length > 0) {
        console.log(`⚠️ TRIPLE CẦN TRÁNH:`, avoidTriples.map(t => `${t.triple}-${t.triple}-${t.triple}(${(t.amount/1000).toFixed(0)}k)`).join(', '));
    }
    
    // Lưu vào biến global để hàm chọn sự kiện sử dụng
    window.avoidNumbers = avoidNumbers;
    window.avoidTriples = avoidTriples;
    
    // Thông báo cho admin biết
    if (autoControlIntensity === 3) {
        showNotification(`🔥 THUA 100%: Công bố ${recommendation} - Người chơi THUA TUYỆT ĐỐI!`, 3000);
    } else {
        showNotification(`🤖 TỰ ĐỘNG: Công bố ${recommendation} - Cho ${currentBetSummary.loseSide} thua ${currentBetSummary.percentageDiff}%`, 3000);
    }
    
    // Tự động chọn kết quả
    selectAdminResult(recommendation);
}

// Reset trạng thái khi công bố xong hoặc mở cửa mới
function resetAdminSelection() {
    adminSelectedResult = null;
    currentBetSummary = null;
    isResultLocked = false; // MỞ KHÓA để có thể chọn lại ván mới
    
    const taiBtn = document.getElementById('adminTaiBtn');
    const xiuBtn = document.getElementById('adminXiuBtn');
    const selectedDisplay = document.getElementById('adminSelectedResult');
    const totalTaiEl = document.getElementById('totalTaiAmount');
    const totalXiuEl = document.getElementById('totalXiuAmount');
    const betSummaryDisplay = document.getElementById('betSummaryDisplay');
    
    // Tắt sáng tất cả nút VÀ MỞ KHÓA
    if (taiBtn) {
        taiBtn.style.border = '3px solid #666';
        taiBtn.style.boxShadow = 'none';
        taiBtn.disabled = false; // MỞ KHÓA
        taiBtn.style.opacity = '1';
        taiBtn.style.cursor = 'pointer';
    }
    if (xiuBtn) {
        xiuBtn.style.border = '3px solid #666';
        xiuBtn.style.boxShadow = 'none';
        xiuBtn.disabled = false; // MỞ KHÓA
        xiuBtn.style.opacity = '1';
        xiuBtn.style.cursor = 'pointer';
    }
    
    // Ẩn thông báo đã chọn
    if (selectedDisplay) {
        selectedDisplay.style.display = 'none';
    }
    
    // Reset tổng tiền về 0
    if (totalTaiEl) totalTaiEl.textContent = '0đ';
    if (totalXiuEl) totalXiuEl.textContent = '0đ';
    
    // Ẩn bảng phân tích
    if (betSummaryDisplay) betSummaryDisplay.style.display = 'none';
    
    console.log('🔄 Đã reset trạng thái Admin - MỞ KHÓA nút Tài/Xỉu');
}

// 🎬 Helper function to play any streaming URL directly (LVPR, HLS, MP4, etc)
function playUrlDirectly(url) {
    const urlInput = document.getElementById('directStreamUrl');
    if (urlInput) {
        urlInput.value = url;
    }
    // Call the play function
    playDirectStream();
}
