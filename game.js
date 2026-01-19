import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// --- Audio Manager (Synth) ---
class AudioManager {
    constructor() {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.5;
        this.masterGain.connect(this.ctx.destination);
    }

    playTone(freq, type, duration, vol = 1) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        osc.connect(gain);
        gain.connect(this.masterGain);
        gain.gain.setValueAtTime(vol, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + duration);
        osc.start();
        osc.stop(this.ctx.currentTime + duration);
    }

    playEngine() {
        // Simple low rumble
        // Logic for engine loop effectively needs meaningful audio handling, 
        // for now we trigger short engine bursts or skip if complex.
    }

    powerUp() {
        this.playTone(600, 'sine', 0.2, 0.3);
        setTimeout(() => this.playTone(1200, 'sine', 0.4, 0.3), 100);
    }

    crash() {
        this.playTone(100, 'sawtooth', 0.5, 0.5);
        this.playTone(50, 'square', 0.8, 0.6);
    }

    bgMusic() {
        // Procedural bassline loop could go here
    }
}

class NeonRacer {
    constructor() {
        this.container = document.getElementById('game-container');
        this.scoreElement = document.getElementById('score-val');
        this.speedElement = document.getElementById('speed-val');
        this.finalScoreElement = document.getElementById('final-score');

        this.state = 'MENU';
        this.score = 0;
        this.baseSpeed = 0.5;
        this.speed = this.baseSpeed;
        this.maxSpeed = 3.0; // Increased max speed
        this.boostMode = false;
        this.boostTimer = 0;

        this.audio = new AudioManager();

        this.init();
        this.setupEvents();
    }

    init() {
        // Scene Setup
        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.FogExp2(0x0a0a20, 0.015); // Dark blueish fog
        this.scene.background = new THREE.Color(0x050510);

        // Camera
        this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
        this.camera.position.set(0, 3, 6);
        this.camera.lookAt(0, 0, -4);

        // Shake container
        this.cameraShake = { x: 0, y: 0 };

        // Renderer
        this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
        this.container.appendChild(this.renderer.domElement);

        // Post Processing (Bloom)
        this.composer = new EffectComposer(this.renderer);
        this.renderPass = new RenderPass(this.scene, this.camera);
        this.composer.addPass(this.renderPass);

        this.bloomPass = new UnrealBloomPass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            1.5, 0.4, 0.85
        );
        this.bloomPass.strength = 2.0; // Stronger bloom
        this.bloomPass.radius = 0.5;
        this.bloomPass.threshold = 0.1;
        this.composer.addPass(this.bloomPass);

        // Lighting
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.2);
        this.scene.add(ambientLight);

        const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
        dirLight.position.set(0, 20, 10);
        this.scene.add(dirLight);

        // Environment
        this.createEnvironment();
        this.createRoad();
        this.createPlayer();

        // Game Objects
        this.obstacles = [];
        this.powerups = [];
        this.lastSpawnTime = 0;
        this.particles = [];

        // Loop
        this.animate = this.animate.bind(this);
        requestAnimationFrame(this.animate);

        // Resize
        window.addEventListener('resize', () => this.onWindowResize(), false);
    }

    createEnvironment() {
        // Cyber Sun
        const sunGeo = new THREE.CircleGeometry(40, 32);
        const sunMat = new THREE.MeshBasicMaterial({ color: 0xff00ff }); // Magenta sun
        this.sun = new THREE.Mesh(sunGeo, sunMat);
        this.sun.position.set(0, 20, -150);
        this.scene.add(this.sun);

        // Sun Glow (Sprite)
        const spriteMat = new THREE.SpriteMaterial({
            color: 0xff00ff,
            blending: THREE.AdditiveBlending
        });
        const sunGlow = new THREE.Sprite(spriteMat);
        sunGlow.scale.set(120, 120, 1);
        this.sun.add(sunGlow);

        // Moving Mountains Wireframe
        const mountainGeo = new THREE.PlaneGeometry(400, 100, 40, 10);
        // Perturb vertices for jagged look
        const pos = mountainGeo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            if (pos.getY(i) > -20) {
                pos.setZ(i, Math.random() * 15);
            }
        }
        mountainGeo.computeVertexNormals();

        const mountainMat = new THREE.MeshBasicMaterial({
            color: 0x00ffff,
            wireframe: true,
            transparent: true,
            opacity: 0.3
        });

        this.terrainLeft = new THREE.Mesh(mountainGeo, mountainMat);
        this.terrainLeft.position.set(-80, 10, -100);
        this.terrainLeft.rotation.x = -Math.PI / 4;
        this.terrainLeft.rotation.z = Math.PI / 8;
        this.scene.add(this.terrainLeft);

        this.terrainRight = new THREE.Mesh(mountainGeo, mountainMat);
        this.terrainRight.position.set(80, 10, -100);
        this.terrainRight.rotation.x = -Math.PI / 4;
        this.terrainRight.rotation.z = -Math.PI / 8;
        this.scene.add(this.terrainRight);
    }

    createRoad() {
        // Moving grid floor
        const gridHelper = new THREE.GridHelper(200, 50, 0xff00ff, 0x110011);
        gridHelper.position.z = -50;
        this.scene.add(gridHelper);
        this.grid = gridHelper;

        // Side lines
        this.lines = [];
        const lineGeo = new THREE.BoxGeometry(0.5, 0.1, 4);
        const lineMat = new THREE.MeshBasicMaterial({ color: 0x00ffff });

        for (let i = 0; i < 25; i++) {
            const leftLine = new THREE.Mesh(lineGeo, lineMat);
            const rightLine = new THREE.Mesh(lineGeo, lineMat);

            leftLine.position.x = -6;
            rightLine.position.x = 6;
            leftLine.position.z = -i * 10;
            rightLine.position.z = -i * 10;

            this.scene.add(leftLine);
            this.scene.add(rightLine);
            this.lines.push(leftLine, rightLine);
        }
    }

    createPlayer() {
        this.player = new THREE.Group();
        this.scene.add(this.player);

        // Styling: Cyber Truck / Sports Car Hybrid
        // Chassis
        const bodyGeo = new THREE.BoxGeometry(1.4, 0.4, 3.0);
        const bodyMat = new THREE.MeshStandardMaterial({
            color: 0x111111,
            roughness: 0.1,
            metalness: 0.9
        });
        const body = new THREE.Mesh(bodyGeo, bodyMat);
        body.position.y = 0.5;
        this.player.add(body);

        // Cabin
        const cabinGeo = new THREE.BoxGeometry(1.0, 0.3, 1.5);
        const cabinMat = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0, metalness: 1 });
        const cabin = new THREE.Mesh(cabinGeo, cabinMat);
        cabin.position.y = 0.9;
        cabin.position.z = -0.2;
        this.player.add(cabin);

        // Neon Underglow
        const neonGeo = new THREE.PlaneGeometry(1.6, 3.2);
        const neonMat = new THREE.MeshBasicMaterial({
            color: 0x00ffff,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.5
        });
        const neon = new THREE.Mesh(neonGeo, neonMat);
        neon.rotation.x = -Math.PI / 2;
        neon.position.y = 0.1;
        this.player.add(neon);

        // Wheels (simple boxes for style)
        const wheelGeo = new THREE.BoxGeometry(0.2, 0.5, 0.5);
        const wheelMat = new THREE.MeshBasicMaterial({ color: 0x333333 });

        const positions = [
            [-0.8, 0.4, 1.0], [0.8, 0.4, 1.0],
            [-0.8, 0.4, -1.0], [0.8, 0.4, -1.0]
        ];

        positions.forEach(pos => {
            const w = new THREE.Mesh(wheelGeo, wheelMat);
            w.position.set(...pos);
            this.player.add(w);
        });

        // Tail Lights
        const tailGeo = new THREE.BoxGeometry(1.2, 0.1, 0.1);
        const tailMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
        const tail = new THREE.Mesh(tailGeo, tailMat);
        tail.position.set(0, 0.6, 1.5);
        this.player.add(tail);

        this.player.position.set(0, 0, 2);

        // Physics
        this.targetX = 0;
    }

    spawnObject() {
        // Randomly choose obstacle or powerup
        const r = Math.random();
        // 80% Obstacle, 20% Powerup
        if (r > 0.2) {
            this.createObstacle();
        } else {
            this.createPowerup();
        }
    }

    createPowerup() {
        const lane = (Math.floor(Math.random() * 3) - 1) * 3;
        const group = new THREE.Group();

        // Blue Sphere
        const geo = new THREE.IcosahedronGeometry(0.5, 0);
        const mat = new THREE.MeshBasicMaterial({ color: 0x0088ff, wireframe: true });
        const mesh = new THREE.Mesh(geo, mat);

        // Inner core
        const core = new THREE.Mesh(
            new THREE.IcosahedronGeometry(0.2, 0),
            new THREE.MeshBasicMaterial({ color: 0xffffff })
        );

        group.add(mesh);
        group.add(core);
        group.position.set(lane, 1, -100);

        this.scene.add(group);
        this.powerups.push({
            mesh: group,
            box: new THREE.Box3().setFromObject(group)
        });
    }

    createObstacle() {
        const type = Math.floor(Math.random() * 3);
        const lane = (Math.floor(Math.random() * 3) - 1) * 3;

        const group = new THREE.Group();

        let mesh;
        if (type === 0) {
            // Neon Box
            const geo = new THREE.BoxGeometry(1.5, 1.5, 1.5);
            const mat = new THREE.MeshStandardMaterial({ color: 0x050510, roughness: 0.1 });
            mesh = new THREE.Mesh(geo, mat);
            // Edges
            const edges = new THREE.EdgesGeometry(geo);
            const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xff0055 }));
            mesh.add(line);
        } else if (type === 1) {
            // Tall Pillar
            const geo = new THREE.CylinderGeometry(0.4, 0.4, 4, 8);
            const mat = new THREE.MeshStandardMaterial({ color: 0xffaa00, roughness: 0.1 });
            mesh = new THREE.Mesh(geo, mat);
            mesh.position.y = 1.5;

            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.05, 8, 16), new THREE.MeshBasicMaterial({ color: 0xffaa00 }));
            ring.rotation.x = Math.PI / 2;
            mesh.add(ring);
        } else {
            // Barrier
            const geo = new THREE.BoxGeometry(2.5, 0.8, 0.5);
            const mat = new THREE.MeshStandardMaterial({ color: 0x00ff00 });
            mesh = new THREE.Mesh(geo, mat);
            const glass = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.6, 0.6), new THREE.MeshBasicMaterial({ color: 0xccffcc, transparent: true, opacity: 0.5 }));
            mesh.add(glass);
        }

        mesh.position.y = 0.75;
        group.add(mesh);

        group.position.set(lane, 0, -100);
        this.scene.add(group);

        this.obstacles.push({
            mesh: group,
            box: new THREE.Box3().setFromObject(group)
        });
    }

    setupEvents() {
        window.addEventListener('keydown', (e) => {
            if (this.state !== 'PLAYING') return;
            if (e.key === 'ArrowLeft' || e.key === 'a') this.moveLeft();
            if (e.key === 'ArrowRight' || e.key === 'd') this.moveRight();
        });

        document.getElementById('start-btn').addEventListener('click', () => {
            this.audio.ctx.resume(); // Unlock audio
            this.startGame();
        });
        document.getElementById('restart-btn').addEventListener('click', () => this.startGame());

        const leftBtn = document.getElementById('btn-left');
        const rightBtn = document.getElementById('btn-right');

        const handleTouchStart = (dir) => {
            if (this.state !== 'PLAYING') return;
            if (dir === 'left') this.moveLeft();
            if (dir === 'right') this.moveRight();
        };

        ['mousedown', 'touchstart'].forEach(evt => {
            leftBtn.addEventListener(evt, (e) => { e.preventDefault(); handleTouchStart('left'); });
            rightBtn.addEventListener(evt, (e) => { e.preventDefault(); handleTouchStart('right'); });
        });
    }

    moveLeft() {
        if (this.targetX > -3) this.targetX -= 3;
    }

    moveRight() {
        if (this.targetX < 3) this.targetX += 3;
    }

    triggerShake(amount) {
        this.cameraShake.x = amount;
        this.cameraShake.y = amount;
    }

    startGame() {
        document.getElementById('start-screen').classList.add('hidden');
        document.getElementById('game-over-screen').classList.add('hidden');

        // Reset
        this.obstacles.forEach(o => this.scene.remove(o.mesh));
        this.powerups.forEach(p => this.scene.remove(p.mesh));
        this.obstacles = [];
        this.powerups = [];

        this.score = 0;
        this.speed = this.baseSpeed;
        this.targetX = 0;
        this.player.position.x = 0;
        this.boostMode = false;

        this.state = 'PLAYING';
    }

    gameOver() {
        this.state = 'GAMEOVER';
        this.finalScoreElement.textContent = Math.floor(this.score);
        document.getElementById('game-over-screen').classList.remove('hidden');
    }

    update() {
        if (this.state !== 'PLAYING') return;

        // --- Difficulty & Speed ---
        // Boost Decay
        if (this.boostMode) {
            this.speed = THREE.MathUtils.lerp(this.speed, this.maxSpeed * 1.5, 0.05);
            this.boostTimer--;
            if (this.boostTimer <= 0) this.boostMode = false;
        } else {
            const targetSpeed = Math.min(this.maxSpeed, this.baseSpeed + (this.score * 0.0002));
            this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, 0.02);
        }

        this.score += this.speed;

        // UI
        this.scoreElement.textContent = Math.floor(this.score);
        this.speedElement.textContent = Math.floor(this.speed * 300); // 300 scale feels faster

        // --- Camera Movement ---
        this.player.position.x += (this.targetX - this.player.position.x) * 0.15;
        this.player.rotation.z = (this.player.position.x - this.targetX) * 0.15;
        this.player.rotation.y = (this.targetX - this.player.position.x) * 0.05;

        // Camera Follow + Shake
        this.camera.position.x = this.player.position.x * 0.3 + (Math.random() - 0.5) * this.cameraShake.x;
        this.camera.position.y = 3 + (Math.random() - 0.5) * this.cameraShake.y;

        // Decaying shake
        this.cameraShake.x *= 0.9;
        this.cameraShake.y *= 0.9;

        // --- World movement ---
        // Grid
        this.grid.position.z += this.speed;
        if (this.grid.position.z > 0) this.grid.position.z = -50;

        // Lines
        this.lines.forEach(line => {
            line.position.z += this.speed;
            if (line.position.z > 10) line.position.z = -100;
        });

        // Terrain
        // Just oscillate them up and down slowly for "alive" feel
        this.terrainLeft.position.z += this.speed * 0.5;
        this.terrainRight.position.z += this.speed * 0.5;
        if (this.terrainLeft.position.z > 0) this.terrainLeft.position.z = -100;
        if (this.terrainRight.position.z > 0) this.terrainRight.position.z = -100;

        // Sun pulsing
        const s = 1 + Math.sin(Date.now() * 0.002) * 0.05;
        this.sun.scale.set(s, s, 1);

        // --- Objects Logic ---
        const now = Date.now();
        const spawnInterval = Math.max(400, 1500 - (this.speed * 600));

        if (now - this.lastSpawnTime > spawnInterval) {
            this.spawnObject();
            this.lastSpawnTime = now;
        }

        this.handleCollisions();
        this.updateParticles();
    }

    handleCollisions() {
        const playerBox = new THREE.Box3().setFromObject(this.player);
        playerBox.expandByScalar(-0.4); // Forgiveness

        // Obstacles
        for (let i = this.obstacles.length - 1; i >= 0; i--) {
            const ob = this.obstacles[i];
            ob.mesh.position.z += this.speed;
            ob.box.setFromObject(ob.mesh);

            if (playerBox.intersectsBox(ob.box)) {
                this.audio.crash();
                this.createExplosion(this.player.position, 0xff0000);
                this.triggerShake(1.0);
                this.gameOver();
            }

            if (ob.mesh.position.z > 10) {
                this.scene.remove(ob.mesh);
                this.obstacles.splice(i, 1);
            }
        }

        // Powerups
        for (let i = this.powerups.length - 1; i >= 0; i--) {
            const p = this.powerups[i];
            p.mesh.position.z += this.speed;
            p.mesh.rotation.y += 0.1;
            p.mesh.rotation.z += 0.1;
            p.box.setFromObject(p.mesh);

            if (playerBox.intersectsBox(p.box)) {
                this.audio.powerUp();
                this.boostMode = true;
                this.boostTimer = 100; // Frames
                this.createExplosion(p.mesh.position, 0x00ffff, 10);
                this.score += 500;

                this.scene.remove(p.mesh);
                this.powerups.splice(i, 1);
                continue;
            }

            if (p.mesh.position.z > 10) {
                this.scene.remove(p.mesh);
                this.powerups.splice(i, 1);
            }
        }
    }

    createExplosion(pos, color, count = 20) {
        for (let i = 0; i < count; i++) {
            const geo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
            const mat = new THREE.MeshBasicMaterial({ color: color });
            const p = new THREE.Mesh(geo, mat);
            p.position.copy(pos);

            p.userData = {
                vel: new THREE.Vector3(
                    (Math.random() - 0.5) * 2,
                    (Math.random() - 0.5) * 2 + 1,
                    (Math.random() - 0.5) * 2
                )
            };

            this.scene.add(p);
            this.particles.push(p);
        }
    }

    updateParticles() {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.position.add(p.userData.vel);
            p.userData.vel.y -= 0.05;
            p.rotation.x += 0.1;
            p.rotation.y += 0.1;
            p.scale.multiplyScalar(0.9);

            if (p.scale.x < 0.01) {
                this.scene.remove(p);
                this.particles.splice(i, 1);
            }
        }
    }

    onWindowResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.composer.setSize(window.innerWidth, window.innerHeight);
    }

    animate() {
        requestAnimationFrame(this.animate);
        this.update();
        this.composer.render();
    }
}

new NeonRacer();
