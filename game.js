// CyberSnake: Neon Genesis - Game Engine

// Game configuration and constants
const GRID_SIZE = 20; // 20x20 tiles
const TILE_COUNT = 20;
const BASE_SPEED = 140; // ms per tick
const FLASH_SPEED = 70;  // ms per tick (2x speed)
const TIMEWARP_SPEED = 220; // ms per tick (slower)

const POWERUP_DURATION = 8000; // ms (8 seconds)

// Colors mapping
const COLORS = {
    bg: '#07030f',
    grid: 'rgba(0, 240, 255, 0.04)',
    snakeHead: '#00ffcc',
    snakeBody: '#00c3ff',
    snakeTail: '#0077ff',
    shieldAura: '#ffbd00',
    food: '#ff007f',
    flash: '#00f0ff',
    timewarp: '#bd00ff',
    shield: '#ffbd00'
};

// Game state variables
let canvas, ctx;
let snake = [];
let direction = 'right';
let nextDirection = 'right';
let food = null;
let activePowerup = null; // 'flash', 'timewarp', or 'shield'
let powerupTimer = 0;
let powerupTimeLeft = 0;
let score = 0;
let highScore = 0;
let gameState = 'START'; // START, PLAYING, PAUSED, GAMEOVER
let lastTickTime = 0;
let particles = [];
let audioEnabled = false;
let audioCtx = null;
let powerupOnBoard = null; // {x, y, type, expireTime}
let screenShake = 0;

// Initialize elements once DOM is loaded
window.addEventListener('DOMContentLoaded', () => {
    canvas = document.getElementById('game-canvas');
    ctx = canvas.getContext('2d');
    
    // Load high score from LocalStorage
    highScore = parseInt(localStorage.getItem('cybersnake_highscore')) || 0;
    document.getElementById('high-score').textContent = formatScore(highScore);
    
    // Set event listeners for keyboard, buttons, and touch
    setupInputListeners();
    
    // Register PWA Service Worker for offline play
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js')
            .then(() => console.log('Service Worker: Active'))
            .catch(err => console.error('Service Worker: Failed', err));
    }
    
    // Start game loop (requestAnimationFrame based)
    requestAnimationFrame(gameLoop);
});

// Setup input listeners for key bindings, swipes, D-pad
function setupInputListeners() {
    // Keyboard controls
    window.addEventListener('keydown', (e) => {
        if (gameState !== 'PLAYING') return;
        
        switch (e.key) {
            case 'ArrowUp':
            case 'w':
            case 'W':
                changeDirection('up');
                break;
            case 'ArrowDown':
            case 's':
            case 'S':
                changeDirection('down');
                break;
            case 'ArrowLeft':
            case 'a':
            case 'A':
                changeDirection('left');
                break;
            case 'ArrowRight':
            case 'd':
            case 'D':
                changeDirection('right');
                break;
            case 'p':
            case 'P':
                togglePause();
                break;
        }
        
        // Prevent default scrolling for arrow keys
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
            e.preventDefault();
        }
    });

    // Touch controls - Swipe detection
    let touchStartX = 0;
    let touchStartY = 0;
    
    canvas.addEventListener('touchstart', (e) => {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        e.preventDefault(); // Disable pinch/scroll on canvas
    }, { passive: false });

    canvas.addEventListener('touchmove', (e) => {
        e.preventDefault(); // Disable scroll
    }, { passive: false });

    canvas.addEventListener('touchend', (e) => {
        if (gameState !== 'PLAYING') return;
        
        let dx = e.changedTouches[0].clientX - touchStartX;
        let dy = e.changedTouches[0].clientY - touchStartY;
        
        // Threshold for swiping
        const threshold = 30;
        
        if (Math.abs(dx) > Math.abs(dy)) {
            if (Math.abs(dx) > threshold) {
                changeDirection(dx > 0 ? 'right' : 'left');
            }
        } else {
            if (Math.abs(dy) > threshold) {
                changeDirection(dy > 0 ? 'down' : 'up');
            }
        }
        e.preventDefault();
    }, { passive: false });

    // D-Pad button handlers
    const bindDpad = (id, dir) => {
        const btn = document.getElementById(id);
        const trigger = (e) => {
            e.preventDefault();
            if (gameState === 'PLAYING') {
                changeDirection(dir);
                playTickSound();
            }
        };
        btn.addEventListener('touchstart', trigger, { passive: false });
        btn.addEventListener('mousedown', trigger);
    };

    bindDpad('btn-up', 'up');
    bindDpad('btn-down', 'down');
    bindDpad('btn-left', 'left');
    bindDpad('btn-right', 'right');

    // Utility buttons
    const startBtn = document.getElementById('start-btn');
    startBtn.addEventListener('click', () => {
        initAudioEngine();
        startGame();
    });

    const audioBtn = document.getElementById('audio-toggle');
    audioBtn.addEventListener('click', () => {
        audioEnabled = !audioEnabled;
        if (audioEnabled) {
            initAudioEngine();
            audioBtn.querySelector('.icon').textContent = '🔊';
            audioBtn.classList.remove('disabled');
            playTone(600, 'sine', 0.1, 0.05);
        } else {
            audioBtn.querySelector('.icon').textContent = '🔇';
        }
    });

    const pauseBtn = document.getElementById('pause-btn');
    pauseBtn.addEventListener('click', () => {
        togglePause();
    });
}

// Direction guard to prevent 180-degree self crashes
function changeDirection(newDir) {
    if (newDir === 'up' && direction !== 'down') nextDirection = 'up';
    else if (newDir === 'down' && direction !== 'up') nextDirection = 'down';
    else if (newDir === 'left' && direction !== 'right') nextDirection = 'left';
    else if (newDir === 'right' && direction !== 'left') nextDirection = 'right';
}

// Web Audio API initialization
function initAudioEngine() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}

// Procedural audio synthesizers
function playTone(freq, type, duration, volume = 0.05) {
    if (!audioCtx || !audioEnabled) return;
    try {
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        osc.type = type;
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        
        gainNode.gain.setValueAtTime(volume, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
        
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
    } catch (e) {
        console.error("Audio error:", e);
    }
}

function playTickSound() {
    playTone(1200, 'sine', 0.05, 0.02);
}

function playEatSound(type) {
    if (type === 'normal') {
        playTone(523.25, 'sine', 0.15, 0.06); // C5
        setTimeout(() => playTone(659.25, 'sine', 0.15, 0.06), 60); // E5
    } else {
        // Powerup chime arpeggio
        let notes = [587.33, 739.99, 880.00, 1174.66]; // D5, F#5, A5, D6
        notes.forEach((freq, index) => {
            setTimeout(() => playTone(freq, 'triangle', 0.25, 0.08), index * 60);
        });
    }
}

function playCrashSound() {
    if (!audioCtx || !audioEnabled) return;
    try {
        const duration = 0.6;
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(180, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(30, audioCtx.currentTime + duration);
        
        gainNode.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
        
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
    } catch(e){}
}

function playShieldPopSound() {
    playTone(880, 'sine', 0.15, 0.08);
    setTimeout(() => playTone(1320, 'sine', 0.25, 0.06), 50);
}

// Particle System
class Particle {
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.vx = (Math.random() - 0.5) * 6;
        this.vy = (Math.random() - 0.5) * 6;
        this.color = color;
        this.size = Math.random() * 3 + 2;
        this.maxLife = Math.random() * 20 + 15;
        this.life = this.maxLife;
    }
    
    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.vx *= 0.95;
        this.vy *= 0.95;
        this.life--;
    }
    
    draw(ctx) {
        ctx.save();
        ctx.globalAlpha = this.life / this.maxLife;
        ctx.shadowBlur = 8;
        ctx.shadowColor = this.color;
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

function spawnExplosion(gridX, gridY, color, count = 12) {
    const pixelX = gridX * GRID_SIZE + GRID_SIZE / 2;
    const pixelY = gridY * GRID_SIZE + GRID_SIZE / 2;
    for (let i = 0; i < count; i++) {
        particles.push(new Particle(pixelX, pixelY, color));
    }
}

// Format scores for HUD output (e.g. 0045)
function formatScore(val) {
    return String(val).padStart(4, '0');
}

// Start Game
function startGame() {
    // Reset snake
    snake = [
        { x: 10, y: 10 },
        { x: 10, y: 11 },
        { x: 10, y: 12 }
    ];
    direction = 'up';
    nextDirection = 'up';
    
    // Reset status
    score = 0;
    activePowerup = null;
    powerupTimer = 0;
    powerupOnBoard = null;
    particles = [];
    screenShake = 0;
    
    document.getElementById('score').textContent = formatScore(score);
    document.getElementById('powerup-badge').classList.add('hidden');
    document.getElementById('pause-btn').removeAttribute('disabled');
    
    spawnNormalFood();
    
    gameState = 'PLAYING';
    document.getElementById('screen-overlay').classList.remove('active');
    document.getElementById('status-text').textContent = "SYSTEM: ENGAGED";
    document.getElementById('status-text').style.color = COLORS.neonCyan;
    
    // Synth start chirp
    playTone(440, 'sine', 0.1, 0.05);
    setTimeout(() => playTone(880, 'sine', 0.2, 0.05), 100);
}

// Spawn regular food
function spawnNormalFood() {
    let freeCells = [];
    
    for (let x = 0; x < TILE_COUNT; x++) {
        for (let y = 0; y < TILE_COUNT; y++) {
            // Check if cell is occupied by snake
            let isOccupied = snake.some(seg => seg.x === x && seg.y === y);
            
            // Check if occupied by powerup item
            if (powerupOnBoard && powerupOnBoard.x === x && powerupOnBoard.y === y) {
                isOccupied = true;
            }
            
            if (!isOccupied) {
                freeCells.push({ x, y });
            }
        }
    }
    
    if (freeCells.length > 0) {
        const randIndex = Math.floor(Math.random() * freeCells.length);
        food = { ...freeCells[randIndex], type: 'normal' };
    }
}

// Roll logic for spawning special items
function checkSpawnPowerup() {
    // 20% chance to spawn a powerup if there isn't already one on board or active
    if (powerupOnBoard || Math.random() > 0.20) return;
    
    let freeCells = [];
    for (let x = 0; x < TILE_COUNT; x++) {
        for (let y = 0; y < TILE_COUNT; y++) {
            let isOccupied = snake.some(seg => seg.x === x && seg.y === y);
            if (food && food.x === x && food.y === y) isOccupied = true;
            
            if (!isOccupied) {
                freeCells.push({ x, y });
            }
        }
    }
    
    if (freeCells.length > 0) {
        const types = ['flash', 'timewarp', 'shield'];
        const randomType = types[Math.floor(Math.random() * types.length)];
        const randIndex = Math.floor(Math.random() * freeCells.length);
        
        powerupOnBoard = {
            ...freeCells[randIndex],
            type: randomType,
            expireTime: Date.now() + 8000 // Disappears in 8 seconds
        };
    }
}

// Game Tick physics (movement, eat, collisions)
function updateGame() {
    direction = nextDirection;
    
    // Handle powerup expiry on grid
    if (powerupOnBoard && Date.now() > powerupOnBoard.expireTime) {
        // Exited board, spawn fading sparkles
        spawnExplosion(powerupOnBoard.x, powerupOnBoard.y, 'rgba(255,255,255,0.2)', 4);
        powerupOnBoard = null;
    }
    
    // Create new head
    const head = { ...snake[0] };
    
    switch (direction) {
        case 'up': head.y--; break;
        case 'down': head.y++; break;
        case 'left': head.x--; break;
        case 'right': head.x++; break;
    }
    
    // Check collisions (Walls or Body)
    let isCollision = false;
    
    // Wall crash check
    if (head.x < 0 || head.x >= TILE_COUNT || head.y < 0 || head.y >= TILE_COUNT) {
        isCollision = true;
    }
    
    // Self crash check (ignore very last segment of tail as it moves out, unless snake is eating)
    if (!isCollision) {
        for (let i = 0; i < snake.length - 1; i++) {
            if (snake[i].x === head.x && snake[i].y === head.y) {
                isCollision = true;
                break;
            }
        }
    }
    
    if (isCollision) {
        if (activePowerup === 'shield') {
            // Shield absorbed crash!
            activePowerup = null;
            document.getElementById('powerup-badge').classList.add('hidden');
            playShieldPopSound();
            screenShake = 15;
            spawnExplosion(head.x, head.y, COLORS.shield, 15);
            // Don't move forward this tick, let the player adjust direction next tick
            return;
        } else {
            // Game Over
            triggerGameOver();
            return;
        }
    }
    
    // Insert new head
    snake.unshift(head);
    
    // Check eating normal food
    if (food && head.x === food.x && head.y === food.y) {
        let earnedPoints = 10;
        if (activePowerup === 'flash') {
            earnedPoints *= 2;
        }
        
        score += earnedPoints;
        document.getElementById('score').textContent = formatScore(score);
        
        playEatSound('normal');
        spawnExplosion(food.x, food.y, COLORS.food, 12);
        
        spawnNormalFood();
        checkSpawnPowerup();
    } 
    // Check eating powerups
    else if (powerupOnBoard && head.x === powerupOnBoard.x && head.y === powerupOnBoard.y) {
        score += 20;
        document.getElementById('score').textContent = formatScore(score);
        
        activePowerup = powerupOnBoard.type;
        powerupTimer = Date.now() + POWERUP_DURATION;
        
        playEatSound('powerup');
        
        let pColor = COLORS.flash;
        if (activePowerup === 'timewarp') pColor = COLORS.timewarp;
        if (activePowerup === 'shield') pColor = COLORS.shield;
        
        spawnExplosion(powerupOnBoard.x, powerupOnBoard.y, pColor, 18);
        activatePowerupUI(activePowerup);
        
        powerupOnBoard = null;
    }
    else {
        // Pop last segment of tail if not feeding
        snake.pop();
    }
}

// Update Active Power-up overlay HUD UI
function activatePowerupUI(type) {
    const badge = document.getElementById('powerup-badge');
    const icon = document.getElementById('powerup-icon');
    const name = document.getElementById('powerup-name');
    
    badge.className = 'powerup-badge'; // reset colors
    badge.classList.add(type);
    
    if (type === 'flash') {
        icon.textContent = '⚡';
        name.textContent = 'FLASH SPEED (2X)';
    } else if (type === 'timewarp') {
        icon.textContent = '🌀';
        name.textContent = 'TIME WARP';
    } else if (type === 'shield') {
        icon.textContent = '🛡️';
        name.textContent = 'QUANTUM SHIELD';
    }
}

// End Game sequence
function triggerGameOver() {
    gameState = 'GAMEOVER';
    playCrashSound();
    screenShake = 25;
    
    // Explode entire snake segments
    snake.forEach((seg, i) => {
        setTimeout(() => {
            spawnExplosion(seg.x, seg.y, i === 0 ? COLORS.snakeHead : COLORS.snakeBody, 6);
        }, i * 40);
    });
    
    // Save High Score
    if (score > highScore) {
        highScore = score;
        localStorage.setItem('cybersnake_highscore', highScore);
        document.getElementById('high-score').textContent = formatScore(highScore);
    }
    
    document.getElementById('pause-btn').setAttribute('disabled', 'true');
    
    // Configure gameover screen overlay
    document.getElementById('overlay-title').textContent = "BAĞLANTI KESİLDİ";
    document.getElementById('overlay-title').className = "neon-title game-over";
    document.getElementById('overlay-desc').innerHTML = `Sistem aşırı yüklendi!<br><br><span style="font-size:1.2rem; font-weight:bold; color:#ff007f;">SKOR: ${formatScore(score)}</span>`;
    document.getElementById('start-btn').textContent = "YENİDEN BAŞLAT";
    document.getElementById('screen-overlay').classList.add('active');
    
    document.getElementById('status-text').textContent = "SYSTEM: DISCONNECTED";
    document.getElementById('status-text').style.color = COLORS.food;
}

// Toggle Pause
function togglePause() {
    if (gameState === 'PLAYING') {
        gameState = 'PAUSED';
        document.getElementById('pause-btn').querySelector('.icon').textContent = '▶';
        document.getElementById('status-text').textContent = "SYSTEM: SUSPENDED";
        document.getElementById('status-text').style.color = COLORS.flash;
        playTone(300, 'sine', 0.1, 0.05);
    } else if (gameState === 'PAUSED') {
        gameState = 'PLAYING';
        document.getElementById('pause-btn').querySelector('.icon').textContent = '⏸';
        document.getElementById('status-text').textContent = "SYSTEM: ENGAGED";
        document.getElementById('status-text').style.color = COLORS.neonCyan;
        playTone(500, 'sine', 0.1, 0.05);
    }
}

// Core Game Loop running at 60 FPS (handling physics timers & smooth animations)
function gameLoop(timestamp) {
    // Handle ticking rate (which changes based on speed powerups)
    let tickDelay = BASE_SPEED;
    
    if (activePowerup === 'flash') {
        tickDelay = FLASH_SPEED;
    } else if (activePowerup === 'timewarp') {
        tickDelay = TIMEWARP_SPEED;
    }
    
    // Check if active powerup has expired
    if (activePowerup) {
        let remaining = powerupTimer - Date.now();
        if (remaining <= 0) {
            activePowerup = null;
            document.getElementById('powerup-badge').classList.add('hidden');
            playTone(350, 'sine', 0.2, 0.03);
        } else {
            // Update active HUD bar
            let percent = (remaining / POWERUP_DURATION) * 100;
            document.getElementById('powerup-progress').style.width = percent + '%';
        }
    }
    
    // Standard game mechanics update on regular interval ticks
    if (gameState === 'PLAYING') {
        if (!lastTickTime) lastTickTime = timestamp;
        let delta = timestamp - lastTickTime;
        
        if (delta >= tickDelay) {
            updateGame();
            lastTickTime = timestamp;
        }
    } else {
        lastTickTime = 0;
    }
    
    // Canvas drawing starts
    draw();
    
    // Loop
    requestAnimationFrame(gameLoop);
}

// Renderer logic
function draw() {
    ctx.save();
    
    // Apply camera shake if needed
    if (screenShake > 0) {
        let dx = (Math.random() - 0.5) * screenShake;
        let dy = (Math.random() - 0.5) * screenShake;
        ctx.translate(dx, dy);
        screenShake *= 0.85;
        if (screenShake < 0.5) screenShake = 0;
    }
    
    // Clear canvas
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Draw neon board border lines
    ctx.strokeStyle = COLORS.snakeHead;
    ctx.lineWidth = 1;
    
    // Draw Grid Lines (pulsating background aesthetic)
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= TILE_COUNT; i++) {
        // Vertical lines
        ctx.beginPath();
        ctx.moveTo(i * GRID_SIZE, 0);
        ctx.lineTo(i * GRID_SIZE, canvas.height);
        ctx.stroke();
        
        // Horizontal lines
        ctx.beginPath();
        ctx.moveTo(0, i * GRID_SIZE);
        ctx.lineTo(canvas.width, i * GRID_SIZE);
        ctx.stroke();
    }
    
    // Update and draw particles (independent of physics ticks for 60fps animations)
    particles = particles.filter(p => p.life > 0);
    particles.forEach(p => {
        p.update();
        p.draw(ctx);
    });
    
    if (gameState !== 'GAMEOVER') {
        // Draw Food
        if (food) {
            drawFoodItem(food);
        }
        
        // Draw Powerup Item on Board
        if (powerupOnBoard) {
            drawFoodItem(powerupOnBoard);
        }
        
        // Draw Snake
        drawSnake();
    }
    
    ctx.restore();
}

// Draw Food or Powerups with neon pulse animations
function drawFoodItem(item) {
    const x = item.x * GRID_SIZE + GRID_SIZE / 2;
    const y = item.y * GRID_SIZE + GRID_SIZE / 2;
    
    let color = COLORS.food;
    let radius = GRID_SIZE / 2 - 3;
    
    // Pulse animation factor
    let pulse = Math.sin(Date.now() / 120) * 2;
    radius += pulse;
    
    ctx.save();
    
    if (item.type === 'normal') {
        ctx.shadowBlur = 10;
        ctx.shadowColor = COLORS.food;
        ctx.fillStyle = COLORS.food;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        
        // Shiny core
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x - 2, y - 2, radius * 0.35, 0, Math.PI * 2);
        ctx.fill();
    } else {
        // Power-ups
        if (item.type === 'flash') color = COLORS.flash;
        else if (item.type === 'timewarp') color = COLORS.timewarp;
        else if (item.type === 'shield') color = COLORS.shield;
        
        ctx.shadowBlur = 15;
        ctx.shadowColor = color;
        ctx.fillStyle = color;
        
        // Draw diamond/star shape for power-ups
        ctx.beginPath();
        ctx.moveTo(x, y - radius);
        ctx.lineTo(x + radius, y);
        ctx.lineTo(x, y + radius);
        ctx.lineTo(x - radius, y);
        ctx.closePath();
        ctx.fill();
        
        // Core symbol icon
        ctx.fillStyle = '#000';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let sym = '⚡';
        if (item.type === 'timewarp') sym = '🌀';
        if (item.type === 'shield') sym = '🛡️';
        ctx.fillText(sym, x, y);
    }
    
    ctx.restore();
}

// Draw the snake with beautiful glowing gradient segments and tails
function drawSnake() {
    if (snake.length === 0) return;
    
    ctx.save();
    
    // Set global shield aura if active
    if (activePowerup === 'shield') {
        ctx.shadowColor = COLORS.shieldAura;
        ctx.shadowBlur = 15;
    }
    
    snake.forEach((seg, index) => {
        const x = seg.x * GRID_SIZE;
        const y = seg.y * GRID_SIZE;
        const width = GRID_SIZE - 2;
        const height = GRID_SIZE - 2;
        
        let color;
        let radius = 6; // rounded corner radius
        
        if (index === 0) {
            // Head
            color = COLORS.snakeHead;
            ctx.fillStyle = color;
            ctx.shadowColor = color;
            ctx.shadowBlur = 12;
            
            // Draw head with rounded corners
            roundRect(ctx, x + 1, y + 1, width, height, 8, true, false);
            
            // Draw eyes depending on current direction
            ctx.fillStyle = '#000';
            let eyeSize = 3;
            if (direction === 'up' || direction === 'down') {
                ctx.fillRect(x + 5, y + (direction === 'up' ? 5 : 12), eyeSize, eyeSize);
                ctx.fillRect(x + 13, y + (direction === 'up' ? 5 : 12), eyeSize, eyeSize);
            } else {
                ctx.fillRect(x + (direction === 'left' ? 5 : 12), y + 5, eyeSize, eyeSize);
                ctx.fillRect(x + (direction === 'left' ? 5 : 12), y + 13, eyeSize, eyeSize);
            }
        } else {
            // Body segments - gradient fade towards tail
            let ratio = index / snake.length;
            
            // Interpolate colors or choose segment sizes
            let shrink = Math.min(index * 0.4, GRID_SIZE / 2 - 2);
            let segW = width - shrink;
            let segH = height - shrink;
            let segX = x + 1 + shrink / 2;
            let segY = y + 1 + shrink / 2;
            
            // Neon cyan to deep blue color gradient index
            let opacity = 1 - ratio * 0.7;
            ctx.shadowBlur = 8 - ratio * 5;
            
            if (activePowerup === 'flash') {
                color = `rgba(0, 240, 255, ${opacity})`;
                ctx.shadowColor = COLORS.flash;
            } else if (activePowerup === 'timewarp') {
                color = `rgba(189, 0, 255, ${opacity})`;
                ctx.shadowColor = COLORS.timewarp;
            } else if (activePowerup === 'shield') {
                color = `rgba(255, 189, 0, ${opacity})`;
                ctx.shadowColor = COLORS.shield;
            } else {
                color = `rgba(0, 195, 255, ${opacity})`;
                ctx.shadowColor = COLORS.snakeBody;
            }
            
            ctx.fillStyle = color;
            roundRect(ctx, segX, segY, segW, segH, Math.max(2, 6 - index * 0.3), true, false);
        }
    });
    
    ctx.restore();
}

// Utility function to draw rounded rectangles
function roundRect(ctx, x, y, width, height, radius, fill, stroke) {
    if (typeof radius === 'undefined') {
        radius = 5;
    }
    if (typeof radius === 'number') {
        radius = {tl: radius, tr: radius, br: radius, bl: radius};
    } else {
        var defaultRadius = {tl: 0, tr: 0, br: 0, bl: 0};
        for (var side in defaultRadius) {
            radius[side] = radius[side] || defaultRadius[side];
        }
    }
    ctx.beginPath();
    ctx.moveTo(x + radius.tl, y);
    ctx.lineTo(x + width - radius.tr, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius.tr);
    ctx.lineTo(x + width, y + height - radius.br);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius.br, y + height);
    ctx.lineTo(x + radius.bl, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius.bl);
    ctx.lineTo(x, y + radius.tl);
    ctx.quadraticCurveTo(x, y, x + radius.tl, y);
    ctx.closePath();
    if (fill) {
        ctx.fill();
    }
    if (stroke) {
        ctx.stroke();
    }
}
